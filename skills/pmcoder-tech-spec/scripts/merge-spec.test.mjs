import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSpec, staleDelta, qualifyRules, capAnchors } from './merge-spec.mjs';

const base = `# u 页面实现规范

## 1. 阅读指引

**页面目标：** 管理模板。

**上游依据：** \`proposal.md\` 中 [\`CAP-2\`](../old/proposal.md)。

## 5. 界面元素

| 标注 | 元素 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|
| \`A.x\` | 按钮 X | 始终可点击 | E-A-01 | [CAP-2/BR-01](../old/proposal.md) |
| \`A.y\` | 按钮 Y | 始终可点击 | E-A-02 | [CAP-2/BR-02](../old/proposal.md) |
`;

// 增量的目的是只写变化：修改行留空的单元格必须沿用基准，否则历史规则链接等未改动内容会丢失
test('修改行只写变化的单元格，留空单元格沿用基准原文', () => {
  const delta = `# u 页面实现规范（增量）

## 5. 界面元素

| 变更 | 标注 | 元素 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| 修改 | \`A.y\` | | 仅建广告时隐藏 | | |
`;
  const r = mergeSpec(base, delta);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.match(r.md, /\| `A\.y` \| 按钮 Y \| 仅建广告时隐藏 \| E-A-02 \| \[CAP-2\/BR-02\]\(\.\.\/old\/proposal\.md\) \|/);
  assert.match(r.md, /\| `A\.x` \| 按钮 X \| 始终可点击 \|/, '未改动的行保持原样');
});

// 段落改一句时不应被迫整节重写：补丁只替换命中的原文，章节其余内容保持基准原文
test('diff 补丁块只替换命中的原文', () => {
  const delta = `# u 页面实现规范（增量）

## 1. 阅读指引

\`\`\`diff
-**上游依据：** \`proposal.md\` 中 [\`CAP-2\`](../old/proposal.md)。
+**上游依据：** \`proposal.md\` 中 [\`CAP-2\`](../old/proposal.md)、\`CAP-5\`。
\`\`\`
`;
  const r = mergeSpec(base, delta);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.match(r.md, /、`CAP-5`。/);
  assert.match(r.md, /\*\*页面目标：\*\* 管理模板。/, '补丁之外的段落保持原样');
  assert.equal(r.stats.patchesApplied, 1);
});

// 另一个变更先归档改写了主规范，本增量原样归档会静默覆盖对方改动，必须在对方归档时报出，并带上改动前后内容供合并
// 只改了同一行的不同单元格时，单元格级合并能保留双方改动，不应误报
test('先归档的变更改了同一单元格时报过时，改了同一行其他单元格时不报', () => {
  const delta = { md: `# u 页面实现规范（增量）\n\n## 5. 界面元素\n\n| 变更 | 标注 | 元素 | 显示规则 | 操作 | 关联规则 |\n|:---|:---|:---|:---|:---|:---|\n| 修改 | \`A.y\` | | 仅建广告时隐藏 | | |\n`, html: null };
  const old = { md: base, html: null };

  const otherCell = { md: base.replace('| 按钮 Y |', '| 按钮 Y（新名称） |'), html: null };
  assert.deepEqual(staleDelta(old, otherCell, delta), [], '对方改的是元素列，本增量只写显示规则列');

  const sameCell = { md: base.replace('| 按钮 Y | 始终可点击 |', '| 按钮 Y | 仅管理员可点击 |'), html: null };
  const stale = staleDelta(old, sameCell, delta);
  assert.equal(stale.length, 1);
  assert.equal(stale[0].code, 'DELTA_STALE');
  assert.match(stale[0].where, /A\.y.*显示规则列/);
  assert.equal(stale[0].before, '始终可点击');
  assert.equal(stale[0].after, '仅管理员可点击');
});

// 本增量要修改的行被先归档的变更删掉时，原样归档会直接失败；要在对方归档时就暴露出来
test('先归档的变更删掉了本增量要修改的行时报过时', () => {
  const delta = { md: `# u 页面实现规范（增量）\n\n## 5. 界面元素\n\n| 变更 | 标注 | 元素 | 显示规则 | 操作 | 关联规则 |\n|:---|:---|:---|:---|:---|:---|\n| 修改 | \`A.y\` | | 仅建广告时隐藏 | | |\n`, html: null };
  const removed = { md: base.replace(/\| `A\.y` .*\n/, ''), html: null };
  const stale = staleDelta({ md: base, html: null }, removed, delta);
  assert.equal(stale[0].code, 'DELTA_ROW_NOT_FOUND');
});

// 原型按画面整体替换：对方改过的画面会被本增量的旧画面覆盖
test('先归档的变更改了本增量也替换的画面时报过时', () => {
  const page = (s) => `<div id="scenes"><section data-scene="P@a">${s}</section><section data-scene="P@b">b</section></div>`;
  const delta = { md: `# u 页面实现规范（增量）\n`, html: '<div id="scenes"><section data-scene="P@a">mine</section></div>' };
  const stale = staleDelta({ md: base, html: page('a') }, { md: base, html: page('a2') }, delta);
  assert.deepEqual(stale.map((s) => s.where), ['画面「P@a」']);
  assert.deepEqual(staleDelta({ md: base, html: page('a') }, { md: base, html: page('a').replace('>b<', '>b2<') }, delta), [], '对方改的是本增量没碰的画面');
});

// 补丁原文对不上基准时必须报错，不能静默跳过：否则归档后主规范缺少本次改动
test('diff 补丁原文找不到或出现多次时报错', () => {
  const missing = mergeSpec(base, `# u 页面实现规范（增量）\n\n## 1. 阅读指引\n\n\`\`\`diff\n-不存在的句子\n+新句子\n\`\`\`\n`);
  assert.equal(missing.ok, false);
  assert.equal(missing.errors[0].code, 'DELTA_PATCH_NOT_FOUND');
  const twice = `${base}\n## 9. 附录\n\n重复\n\n重复\n`;
  const ambiguous = mergeSpec(twice, `# u 页面实现规范（增量）\n\n## 9. 附录\n\n\`\`\`diff\n-重复\n+唯一\n\`\`\`\n`);
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.errors[0].code, 'DELTA_PATCH_AMBIGUOUS');
});

// 读者点开规则链接要直接落在对应能力章节，而不是 proposal.md 顶部；来源中没有对应 CAP 标题时仍保留文件级链接
test('qualifyRules 把 CAP 与 CAP/BR 链接到 proposal.md 的 CAP 章节锚点', () => {
  const anchors = capAnchors('# 提案\n\n### CAP-1：**多平台任务管理**\n\n#### 业务规则\n\n### CAP-2：模板库\n');
  assert.equal(anchors.get('CAP-1'), 'cap-1多平台任务管理');
  const out = qualifyRules('见 CAP-1、CAP-2/BR-03、`CAP-1/BR-01`、CAP-9、BR-05。', 'p.md', anchors);
  assert.equal(out, '见 [CAP-1](p.md#cap-1多平台任务管理)、[CAP-2/BR-03](p.md#cap-2模板库)、[`CAP-1/BR-01`](p.md#cap-1多平台任务管理)、[CAP-9](p.md)、[BR-05](p.md)。');
});
