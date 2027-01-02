import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { context, knowledgeLinkage } from '../lib/context.mjs';

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'truss-context-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'repo');
  mkdirSync(root);
  function write(path, text) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return { root, write };
}

test('按实验主题检索报告并追溯轮次，实验结论与生效规范独立', t => {
  const { root, write } = workspace(t);
  const report = 'truss/poc/payment/poc-report.md';
  const round = 'truss/poc/payment/A-01/round-01.md';
  write(report, '# 支付重试\n[实测](A-01/round-01.md)');
  write(round, '# 支付重试记录');
  write('truss/poc/payment/A-01/README.md', '# 支付重试复现');
  const { results } = context(root, { query: '支付重试' });
  assert.deepEqual(results.map(hit => hit.path), [report]);
  assert.equal(results[0].source, 'poc');
  assert.deepEqual(context(root, { source: 'poc' }).results.map(hit => hit.path), [report]);
  assert.equal(context(root, { source: 'project' }).total, 0);
  assert.deepEqual(results[0].references, [round]);
});

test('变更方案和草稿不能充当现行退款规则，删除生效原文后命中消失', t => {
  const { root, write } = workspace(t);
  assert.deepEqual(context(root), { total: 0, results: [] });
  write('truss/changes/item/design.md', '# 按件退款');
  write('truss/knowledge/old.md', '---\nstatus: deprecated\n---\n# 已废弃的退款规则');
  write('truss/changes/partial/design.md', '# 部分退款');
  write('truss/specs/draft.md', '---\nstatus: draft\n---\n# 待定规则');
  write('truss/specs/order.md', '# 整单退款');
  assert.deepEqual(context(root).results.map(hit => hit.title), ['整单退款']);
  assert.deepEqual(context(root, { change: 'item' }).results.map(hit => hit.title), ['按件退款']);
  assert.equal(context(root, { source: 'all' }).total, 3);
  rmSync(join(root, 'truss/specs/order.md'));
  assert.equal(context(root, { source: 'spec' }).total, 0);
});

test('没有正文的变更可以从已选产物、用途和文件前置追溯到目标', t => {
  const { root, write } = workspace(t);
  const dir = 'truss/changes/query/';
  write(dir + 'change.md', [
    '---', 'goal: 查询优化', 'schema: auto', 'artifacts:',
    '  results: {output: result.md, deps: [data.md], reason: benchmark, consumer: 服务组, required: true}', '---',
  ].join('\n'));
  const hit = context(root, { change: 'query', query: 'benchmark', path: dir + 'data.md' }).results[0];
  assert.equal(hit.title, '查询优化');
  assert.equal(hit.snippet, hit.title);
  assert.equal(hit.line, 2);
  assert.deepEqual(hit.references, [dir + 'result.md', dir + 'data.md']);
  assert.equal(context(root, { change: 'query', query: 'prototype' }).total, 0);
});

test('按意图和适用范围查询，依赖声明变化或依据缺失时保留经验原文并提示复核', t => {
  const { root, write } = workspace(t);
  write('truss/knowledge/order.md', [
    '---', 'title: 兼容策略', 'paths: [src/orders/**]', 'tags: [refund]',
    'dependencies: {sdk: "^1.1.0"}', 'evidence: [test/payment.js]', '---', '',
    '# 支付', '', '平台只支持整单退款。',
  ].join('\r\n'));
  write('test/payment.js', '');
  write('package.json', JSON.stringify({ dependencies: { sdk: '^1.1.0' } }));
  const path = 'src/orders/refund.ts';
  const hit = context(root, { query: '退款方式', path }).results[0];
  assert.equal(hit.line, 11);
  assert.equal(hit.snippet, '平台只支持整单退款。');
  assert.equal(hit.title, '兼容策略');
  assert.equal(hit.needsReview, false);
  assert.equal(context(root, { path: 'src/cache.js', query: '退款' }).total, 0);
  write('package.json', JSON.stringify({ dependencies: { sdk: '^2.0.0' } }));
  rmSync(join(root, 'test/payment.js'));
  const stale = context(root, { query: 'Refund' }).results[0];
  assert.equal(stale.needsReview, true);
  assert.deepEqual(stale.reviewReasons, [
    { type: 'missing-evidence', path: 'test/payment.js' },
    { type: 'dependency', name: 'sdk', expected: '^1.1.0', actual: '^2.0.0' },
  ]);
});

test('动态发现已有文档，按本地链接定位代码路径并优先返回命中标题', t => {
  const { root, write } = workspace(t);
  write('README.md', '# Welcome\n\nPayment');
  write('sdk/docs/design.md', '# Payment\n\n[接口](../src/api.ts#types)');
  const reference = context(root, { path: 'sdk/src/api.ts' }).results[0];
  assert.equal(reference.source, 'project');
  assert.equal(reference.line, 3);
  assert.deepEqual(reference.references, ['sdk/src/api.ts']);
  const { results, total } = context(root, { query: 'payment', limit: '1' });
  assert.equal(total, 2);
  assert.equal(results.length, 1);
  assert.equal(results[0].path, 'sdk/docs/design.md');
});

test('自动发现跳过私密、隐藏、被忽略和链接文件，拒绝越界输入', t => {
  const { root, write } = workspace(t);
  execFileSync('git', ['init', '-q'], { cwd: root });
  write('.gitignore', 'docs/local.md');
  write('docs/local.md', 'local');
  write('docs/private.md', 'private');
  write('docs/.hidden.md', 'hidden');
  write('truss/changes/latest/docs/notes.md', 'candidate');
  write('../outside.md', 'outside');
  symlinkSync('../outside.md', join(root, 'README.md'));
  assert.equal(context(root).total, 0);
  assert.throws(() => context(root, { path: '../outside.md' }), { code: 'PATH' });
  assert.throws(() => context(root, { change: '../latest' }), { code: 'CHANGE' });
  write('truss/knowledge/example.md', '---\nevidence: [../outside.md]\n---\n# Example');
  assert.throws(() => context(root), { code: 'PATH' });
});

test('knowledgeLinkage 识别生效状态与标题回退并跳过私密知识文件', t => {
  const { root, write } = workspace(t);
  assert.deepEqual(knowledgeLinkage(root, ['src/a.ts']), { staleKnowledge: [], affectedKnowledge: [] });
  write('truss/knowledge/plain.md', '---\npaths: [src/**]\n---\n无标题正文\n');
  write('truss/knowledge/draft.md', '---\nstatus: draft\npaths: [src/**]\nevidence: [missing.md]\n---\n# 草稿');
  write('truss/knowledge/private-note.md', '---\npaths: [src/**]\nevidence: [missing.md]\n---\n# 私密');
  write('truss/knowledge/hidden.md', '---\npaths: [src/**]\n---\n# 点文件\n正文');
  write('truss/knowledge/config-note.md', '---\npaths: [.config/**]\n---\n# 配置');
  const result = knowledgeLinkage(root, ['src/.hidden/a.ts', '.config/app.yaml']);
  assert.deepEqual(result.staleKnowledge, []);
  assert.deepEqual(result.affectedKnowledge, [
    { path: 'truss/knowledge/config-note.md', title: '配置', matchedFiles: ['.config/app.yaml'] },
    { path: 'truss/knowledge/hidden.md', title: '点文件', matchedFiles: ['src/.hidden/a.ts'] },
    { path: 'truss/knowledge/plain.md', title: 'plain.md', matchedFiles: ['src/.hidden/a.ts'] },
  ]);
});
