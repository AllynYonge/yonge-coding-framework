import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { scanRefs, resolveRefs, linkRefs, readProposal, ownChange } from './rule-refs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const parse = (md) => unified().use(remarkParse).use(remarkGfm).parse(md);

const proposal = (title, rules) => `# ${title}\n\n## 四、各能力详述\n\n### FEAT-1：**${title}**\n\n#### 业务规则\n\n${rules.map((r, i) => `- BR-0${i + 1}：${r}`).join('\n')}\n`;

// openspec/changes/alpha（进行中）与 openspec/changes/archive/2026-01-01-beta（已归档）的编号都从 FEAT-1/BR-01 开始
function project(extra = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'rule-refs-'));
  const files = {
    'openspec/changes/alpha/proposal.md': proposal('登录', ['alpha 的第一条规则', 'alpha 的第二条规则']),
    'openspec/changes/archive/2026-01-01-beta/proposal.md': proposal('注册', ['beta 的第一条规则']),
    ...extra,
  };
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  return { root, spec: path.join(root, 'openspec/changes/alpha/specs/u/spec.md') };
}

const resolve = (md, spec) => resolveRefs({ md, tree: parse(md), specPath: spec });
const codes = (r) => r.errors.map((e) => e.code);

test('独立规范只使用指定需求文件，跟踪目录仍按自己的来源解析', (t) => {
  const { root, spec } = project({ 'docs/refund-proposal.md': proposal('退款', ['已支付']) });
  const previous = process.env.PMCODER_PROPOSAL;
  t.after(() => {
    rmSync(root, { recursive: true });
    if (previous === undefined) delete process.env.PMCODER_PROPOSAL;
    else process.env.PMCODER_PROPOSAL = previous;
  });
  process.env.PMCODER_PROPOSAL = path.join(root, 'docs/refund-proposal.md');
  const file = path.join(root, 'docs/specs/u/spec.md');
  const result = resolve('refund:FEAT-1/BR-01', file);
  assert.deepEqual(result.errors, []);
  assert.match(result.rules['refund:FEAT-1/BR-01'], /已支付/);
  assert.equal(result.own.proposalFile, process.env.PMCODER_PROPOSAL);
  assert.deepEqual(codes(resolve('refund:FEAT-1/BR-02', file)), ['REF_UNKNOWN_RULE']);
  assert.deepEqual(codes(resolve('refund:FEAT-1/BR-01', spec)), ['REF_UNKNOWN_CHANGE']);
});

test('不同变更的同一编号各自指向自己的规则正文', () => {
  const { root, spec } = project();
  const r = resolve('见 alpha:FEAT-1/BR-01 与 beta:FEAT-1/BR-01。', spec);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.refs.map((x) => x.key), ['alpha:FEAT-1/BR-01', 'beta:FEAT-1/BR-01']);
  assert.match(r.rules['alpha:FEAT-1/BR-01'], /alpha 的第一条规则/);
  assert.match(r.rules['beta:FEAT-1/BR-01'], /beta 的第一条规则/);
  rmSync(root, { recursive: true });
});

test('裸写的编号报 REF_UNPREFIXED，包括单独的 BR 编号', () => {
  const { root, spec } = project();
  assert.deepEqual(codes(resolve('见 FEAT-1/BR-01，以及 BR-02。', spec)), ['REF_UNPREFIXED', 'REF_UNPREFIXED']);
  rmSync(root, { recursive: true });
});

test('前缀指向不存在的变更报 REF_UNKNOWN_CHANGE', () => {
  const { root, spec } = project();
  assert.deepEqual(codes(resolve('见 gamma:FEAT-1/BR-01。', spec)), ['REF_UNKNOWN_CHANGE']);
  rmSync(root, { recursive: true });
});

test('归档变更的前缀不带日期，带日期的写法找不到变更', () => {
  const { root, spec } = project();
  assert.deepEqual(codes(resolve('见 2026-01-01-beta:FEAT-1/BR-01。', spec)), ['REF_UNKNOWN_CHANGE']);
  rmSync(root, { recursive: true });
});

test('变更存在但规则不存在报 REF_UNKNOWN_RULE', () => {
  const { root, spec } = project();
  assert.deepEqual(codes(resolve('见 alpha:FEAT-1/BR-09 与 alpha:FEAT-7。', spec)), ['REF_UNKNOWN_RULE', 'REF_UNKNOWN_RULE']);
  rmSync(root, { recursive: true });
});

test('进行中与已归档目录同名时报 REF_AMBIGUOUS_CHANGE', () => {
  const { root, spec } = project({ 'openspec/changes/beta/proposal.md': proposal('注册', ['x']) });
  assert.deepEqual(codes(resolve('见 beta:FEAT-1/BR-01。', spec)), ['REF_AMBIGUOUS_CHANGE']);
  rmSync(root, { recursive: true });
});

test('只引用能力时核对 FEAT 编号', () => {
  const { root, spec } = project();
  assert.deepEqual(resolve('关联 alpha:FEAT-1。', spec).errors, []);
  assert.deepEqual(codes(resolve('关联 alpha:FEAT-2。', spec)), ['REF_UNKNOWN_RULE']);
  rmSync(root, { recursive: true });
});

test('围栏代码块里的编号不是引用', () => {
  const { root, spec } = project();
  const r = resolve('```diff\n-见 FEAT-1/BR-01\n```\n', spec);
  assert.deepEqual(r.refs, []);
  rmSync(root, { recursive: true });
});

test('指向 proposal.md 的旧式链接按链接地址确定来源变更', () => {
  const { root, spec } = project();
  const r = resolve('[`FEAT-1/BR-01`](../../../../changes/archive/2026-01-01-beta/proposal.md#feat-1注册)', spec);
  assert.deepEqual(r.errors, []);
  assert.equal(r.refs[0].key, 'beta:FEAT-1/BR-01');
  rmSync(root, { recursive: true });
});

test('错误位置带所在标题与行号，调用方无需读源码就能定位', () => {
  const { root, spec } = project();
  const [e] = resolve('# 标题\n\n## 3. 逻辑\n\n第一行\n见 FEAT-1/BR-01\n', spec).errors;
  assert.match(e.where, /「3\. 逻辑」第 6 行/);
  assert.ok(e.fix);
  rmSync(root, { recursive: true });
});

test('本变更与其 proposal 按路径确定，主规范不属于任何变更', () => {
  const { root, spec } = project();
  assert.equal(ownChange(spec).name, 'alpha');
  assert.equal(ownChange(path.join(root, 'openspec/changes/archive/2026-01-01-beta/specs/u/spec.md')).name, 'beta');
  assert.equal(ownChange(path.join(root, 'openspec/specs/features/m/units/u/spec.md')), null);
  rmSync(root, { recursive: true });
});

test('能力锚点与渲染器的标题锚点一致，规则正文保留行内格式', () => {
  const { root } = project({ 'openspec/changes/alpha/proposal.md': '### FEAT-1：**登录**\n\n- BR-01：**加粗**规则\n' });
  const p = readProposal(path.join(root, 'openspec/changes/alpha'));
  assert.equal(p.anchors.get('FEAT-1'), 'feat-1登录');
  assert.equal(p.rules.get('FEAT-1/BR-01'), '<p><strong>加粗</strong>规则</p>');
  rmSync(root, { recursive: true });
});

test('改写成链接：路径相对输出文件，文字保留完整引用，行内代码整体作为链接文字', () => {
  const { root, spec } = project();
  const md = '见 alpha:FEAT-1/BR-01，`beta:FEAT-1/BR-01`。\n';
  const out = path.join(root, 'openspec/specs/features/m/units/u/spec.md');
  const r = resolveRefs({ md, tree: parse(md), specPath: spec });
  const linked = linkRefs(md, r.refs, out);
  assert.equal(
    linked.md,
    '见 [alpha:FEAT-1/BR-01](../../../../../changes/alpha/proposal.md#feat-1登录)，[`beta:FEAT-1/BR-01`](../../../../../changes/archive/2026-01-01-beta/proposal.md#feat-1注册)。\n',
  );
  assert.equal(linked.linked, 2);
  rmSync(root, { recursive: true });
});

test('已是链接的引用不再改写，重复运行结果不变', () => {
  const { root, spec } = project();
  const md = '见 alpha:FEAT-1/BR-01。\n';
  const once = linkRefs(md, resolveRefs({ md, tree: parse(md), specPath: spec }).refs, spec).md;
  const again = linkRefs(once, resolveRefs({ md: once, tree: parse(once), specPath: spec }).refs, spec);
  assert.equal(again.md, once);
  assert.equal(again.linked, 0);
  rmSync(root, { recursive: true });
});

test('merge-unit-spec 把引用写成链接并写出文件；引用不合法时失败且不写文件', () => {
  const { root, spec } = project();
  const unit = path.dirname(spec);
  const out = path.join(root, 'openspec/specs/features/m/units/u/spec.md');
  const run = () => spawnSync(process.execPath, [path.join(here, 'merge-unit-spec.mjs'), unit, '--out', out], { encoding: 'utf8' });
  mkdirSync(unit, { recursive: true });

  writeFileSync(spec, '# u (u)\n\n见 alpha:FEAT-1/BR-02。\n');
  const ok = run();
  assert.equal(ok.status, 0, ok.stdout);
  assert.equal(JSON.parse(ok.stdout).stats.refsLinked, 1);
  assert.equal(readFileSync(out, 'utf8'), '# u (u)\n\n见 [alpha:FEAT-1/BR-02](../../../../../changes/alpha/proposal.md#feat-1登录)。\n');

  rmSync(out);
  writeFileSync(spec, '# u (u)\n\n见 FEAT-1/BR-02。\n');
  const bad = run();
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).errors[0].code, 'REF_UNPREFIXED');
  assert.equal(spawnSync('test', ['-e', out]).status, 1);
  rmSync(root, { recursive: true });
});

test('scanRefs 记录引用所在位置与是否整段行内代码', () => {
  const md = '见 `alpha:FEAT-1/BR-01` 与 `x alpha:FEAT-1/BR-01`\n';
  const refs = scanRefs(parse(md), md);
  assert.deepEqual(refs.map((r) => r.whole), [true, false]);
  assert.equal(md.slice(refs[0].at, refs[0].at + refs[0].raw.length), 'alpha:FEAT-1/BR-01');
});

test('独立目录中的规范在设置 PMCODER_ROOT 时能定位工作区中的变更规则', (t) => {
  const { root } = project();
  const prevRoot = process.env.PMCODER_ROOT;
  const prevProp = process.env.PMCODER_PROPOSAL;
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    if (prevRoot === undefined) delete process.env.PMCODER_ROOT;
    else process.env.PMCODER_ROOT = prevRoot;
    if (prevProp === undefined) delete process.env.PMCODER_PROPOSAL;
    else process.env.PMCODER_PROPOSAL = prevProp;
  });
  delete process.env.PMCODER_PROPOSAL;
  process.env.PMCODER_ROOT = path.join(root, 'openspec');
  const standaloneSpec = path.join(root, 'docs/specs/u/spec.md');
  const r = resolve('见 alpha:FEAT-1/BR-01。', standaloneSpec);
  assert.deepEqual(r.errors, []);
  assert.match(r.rules['alpha:FEAT-1/BR-01'], /alpha 的第一条规则/);
});

test('兼容加粗、反引号及嵌套列表包裹的 BR-xx 规则定义', (t) => {
  const customProposal = [
    '# 变更',
    '',
    '## 四、各能力详述',
    '',
    '### FEAT-1：登录',
    '',
    '- **BR-01**：只加粗编号',
    '- **BR-02：** 连冒号加粗',
    '- `BR-03`：行内代码编号',
    '- **BR-04：整句连编号加粗**，后续补充',
    '- **业务规则：**',
    '  - BR-05：嵌套子项规则',
    '',
  ].join('\n');
  const { root, spec } = project({ 'openspec/changes/alpha/proposal.md': customProposal });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const r = resolve('见 alpha:FEAT-1/BR-01、alpha:FEAT-1/BR-02、alpha:FEAT-1/BR-03、alpha:FEAT-1/BR-04、alpha:FEAT-1/BR-05。', spec);
  assert.deepEqual(r.errors, []);
  assert.match(r.rules['alpha:FEAT-1/BR-01'], /只加粗编号/);
  assert.match(r.rules['alpha:FEAT-1/BR-02'], /连冒号加粗/);
  assert.match(r.rules['alpha:FEAT-1/BR-03'], /行内代码编号/);
  assert.match(r.rules['alpha:FEAT-1/BR-04'], /<strong>整句连编号加粗<\/strong>，后续补充/);
  assert.doesNotMatch(r.rules['alpha:FEAT-1/BR-04'], /\*\*/);
  assert.match(r.rules['alpha:FEAT-1/BR-05'], /嵌套子项规则/);
});
