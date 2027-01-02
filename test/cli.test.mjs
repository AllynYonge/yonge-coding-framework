import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

function fixture(t, refund = '{"cents": 100}') {
  const root = mkdtempSync(join(tmpdir(), 'truss-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root });
  git('init', '-q', '-b', 'main');
  const write = (name, text) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const cli = (args, code = 0, cwd = root) => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '../bin/truss.mjs'), ...args], { cwd, encoding: 'utf8' });
    assert.equal(r.status, code, r.stdout + r.stderr);
    const output = JSON.parse(r.stdout);
    assert.equal(output.ok, code === 0);
    return output;
  };
  const commit = () => {
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture');
  };
  write('refund.json', refund);
  write('truss/config.yaml', [
    'checks:',
    '  client:',
    `    command: [node, -e, "process.exit(Number(require('./refund.json').cents !== 100))"]`,
    'rules:',
    '  refunds:',
    '    paths: [refund.json, truss/specs/**]',
    '    checks: [client]',
  ].join('\n'));
  commit();
  return { root, cli, write, git, commit };
}

test('按实跑记录核对增量验收、失败恢复、输入与命令变化及日志失效', t => {
  const { cli, root, write, commit } = fixture(t);
  write('.gitignore', '/calls\n/fail\n');
  write('probe.cjs', [
    "const fs = require('node:fs');",
    "fs.appendFileSync('calls', process.argv[2]);",
    "if (process.argv[2] === 'B' && fs.existsSync('fail')) process.exit(1);",
  ].join('\n'));
  const config = [
    'checks:',
    '  client: {command: [node, probe.cjs, A], inputs: [refund.json, probe.cjs]}',
    '  docs: {command: [node, probe.cjs, B], inputs: [notes.md, probe.cjs]}',
    'rules:',
    '  client: {paths: [refund.json], contracts: [api.json], checks: [client]}',
    '  docs: {paths: [notes.md], checks: [docs]}',
  ].join('\n');
  write('truss/config.yaml', config);
  commit();
  write('refund.json', '{}');
  write('notes.md', '说明');
  const args = ['check', '--base', 'main'];
  const run = (expected, code = 0, ...flags) => {
    const result = cli([...args, '--run', ...flags], code);
    assert.equal(readFileSync(join(root, 'calls'), 'utf8'), expected);
    return result;
  };
  assert.deepEqual(cli(args, 1).nextSteps.map(s => s.action), ['run-checks']);
  assert.deepEqual(run('AB').executed, ['client', 'docs']);
  assert.deepEqual(run('AB').reused, ['client', 'docs']);
  write('fail', '');
  const failed = run('ABAB', 1, '--force');
  assert.deepEqual(failed.nextSteps.map(s => s.action), ['repair-check']);
  assert.equal(cli(args, 1).results[1].status, 'failed');
  write('api.json', '{}');
  write('unmapped.proto', 'syntax = "proto3";');
  const gaps = cli(args, 1);
  assert.deepEqual(gaps.nextSteps.map(s => s.action), ['resolve-policy', 'repair-check', 'run-checks']);
  assert.deepEqual(gaps.nextSteps[1].checks, ['docs']);
  assert.deepEqual(gaps.nextSteps[2].checks, ['client']);
  for (const file of ['api.json', 'unmapped.proto', 'fail']) rmSync(join(root, file));
  assert.deepEqual(run('ABABB').executed, ['docs']);
  write('refund.json', '{"cents":42}');
  const changed = run('ABABBA');
  assert.deepEqual(changed.reused, ['docs']);
  writeFileSync(changed.results[0].evidence.log, '损坏');
  rmSync(changed.results[1].evidence.log);
  assert.deepEqual(run('ABABBAAB').executed, ['client', 'docs']);
  write('truss/config.yaml', config.replace('probe.cjs, A', 'probe.cjs, C'));
  const updated = run('ABABBAABACB', 1);
  assert.deepEqual(updated.executed, ['baseline-client:required', 'client', 'docs']);
  assert.deepEqual(updated.nextSteps.map(s => s.action), ['request-review']);
});

test('执行期间候选变化时不缓存本轮成功，恢复原输入也需要重验', t => {
  const { cli, write, commit } = fixture(t);
  write('truss/config.yaml', [
    'checks:',
    '  edit: {command: [node, mutate.cjs]}',
    'rules: {refund: {paths: [refund.json], checks: [edit]}}',
  ].join('\n'));
  write('mutate.cjs', "require('node:fs').writeFileSync('refund.json', '{}')");
  commit();
  write('refund.json', '{"cents":50}');
  const result = cli(['check', '--run'], 1);
  assert.deepEqual(result.nextSteps.map(s => s.action), ['retry-snapshot']);
  write('refund.json', '{"cents":50}');
  assert.equal(cli(['check'], 1).results[0].status, 'missing');
});

test('记录实验不改变业务检查的验收版本', t => {
  const { cli, write } = fixture(t);
  write('refund.json', '{"cents":100}');
  const before = cli(['check', '--run']);
  write('truss/poc/refund/poc-report.md', '# 退款验证');
  const after = cli(['check']);
  assert.equal(after.version, before.version);
  assert.equal(after.results[0].status, 'passed');
});

test('受管入口替换软链时保留旧路径影响并跟踪新文件的变化', t => {
  const { root, cli, write, commit } = fixture(t);
  const entry = '.agents/skills/truss';
  mkdirSync(join(root, dirname(entry)), { recursive: true });
  symlinkSync('../../skills/truss', join(root, entry));
  commit();
  rmSync(join(root, entry));
  write(entry + '/SKILL.md', 'v1');
  write('refund.json', '{"cents":100}');
  const result = cli(['check','--run']);
  assert.ok(result.changed.includes(entry));
  write(entry + '/SKILL.md', 'v2');
  assert.equal(cli(['check'], 1).results[0].status, 'stale');
});

test('首次检查根提交时必须执行匹配的规则', t => {
  const { cli } = fixture(t, '{"amount":100}');
  const result = cli(['check','--run'], 1);
  assert.ok(result.changed.includes('refund.json'));
  assert.deepEqual(result.requiredChecks, ['client']);
  assert.equal(result.results[0].status, 'failed');
});

test('同一候选重跑后必须取得对应本轮的独立复核', t => {
  const { cli, write } = fixture(t);
  cli(['change','create','risk','--goal','核对退款','--review']);
  write('refund.json', '{"cents":100}');
  const args = ['check','--change','risk'];
  const receipt = 'truss/changes/risk/evidence/review.json';
  const approve = version => write(receipt, JSON.stringify({ version, reviewer: 'B', verdict: 'PASS', findings: '已核对退款' }));
  const first = cli([...args,'--run'], 1);
  assert.deepEqual(first.nextSteps.map(s => s.action), ['request-review']);
  assert.match(first.errors[0].fix, /独立复核者.*--receipt/);
  assert.doesNotMatch(first.errors[0].fix, /--run/);
  assert.equal(cli([...args,'--run'], 1).reviewVersion, first.reviewVersion);
  const { acceptance } = cli(['change', 'show', 'risk']);
  assert.equal(acceptance.reviewVersion, first.reviewVersion);
  assert.deepEqual(acceptance.nextSteps, first.nextSteps);
  approve(first.reviewVersion);
  cli([...args,'--receipt',receipt]);
  assert.deepEqual(cli(['change', 'show', 'risk']).evidence.map(item => item.id), ['client', 'independent-review']);
  const reused = cli([...args,'--run']);
  assert.equal(reused.reviewVersion, first.reviewVersion);
  assert.deepEqual(reused.reused, ['client']);
  assert.deepEqual(reused.executed, []);
  assert.deepEqual(reused.nextSteps, []);
  const next = cli([...args,'--run','--force'], 1);
  assert.deepEqual(next.executed, ['client']);
  assert.equal(first.version, next.version);
  assert.equal(cli([...args,'--receipt',receipt], 1).errors[0].code, 'STALE_REVIEW');
  assert.notEqual(first.reviewVersion, next.reviewVersion);
  assert.equal(cli(args, 1).reviewVersion, next.reviewVersion);
  approve(next.reviewVersion);
  cli([...args,'--receipt',receipt]);
  cli(['change','publish','risk']);
  cli(args);
});

test('无效基线不会创建变更或污染已有变更的约束', t => {
  const { cli, write } = fixture(t);
  const create = ['change','create','base','--goal','核对分支'];
  assert.equal(cli([...create,'--base','typo'], 1).errors[0].code, 'BASE');
  const original = cli(create);
  write('refund.json', '{"cents":100}');
  const args = ['check','--change','base','--run'];
  assert.equal(cli([...args,'--review','--base','typo'], 1).errors[0].code, 'BASE');
  assert.equal(cli(['change','show','base']).revision, original.revision);
  cli([...args,'--base','main']);
  assert.equal(cli(['change','show','base']).base, 'main');
});

test('限定 inputs 的检查复用无关变更前的证据，关联契约和设计仍参与验收', t => {
  const { cli, write, commit } = fixture(t);
  write('truss/config.yaml', [
    'checks:',
    '  client: {command: [node, --version], inputs: [refund.json]}',
    '  docs: {command: [node, --version], inputs: ["docs/**"]}',
    'rules:',
    '  refund: {paths: [refund.json], contracts: [api.json], checks: [client]}',
    '  docs: {paths: ["docs/**"], checks: [docs]}',
  ].join('\n'));
  commit();
  cli(['change','create','scope','--goal','核对契约']);
  write('refund.json', '{"cents":100}');
  write('api.json', '{}');
  const args = ['check','--change','scope'];
  cli([...args,'--run']);
  write('notes.md', '说明');
  cli(args);
  write('docs/help.md', '用法');
  assert.deepEqual(cli(args, 1).completed, ['client']);
  write('api.json', '{"cents":100}');
  assert.equal(cli(args, 1).results[0].status, 'stale');
  cli([...args,'--run']);
  write('truss/changes/scope/design.md', '按分计算');
  assert.deepEqual(cli(args, 1).results.map(item => item.status), ['stale', 'stale']);
});

test('旧客户端失败、输入变化、失去证据时阻断交付', t => {
  const { cli, write } = fixture(t);
  write('refund.json', '{"amount":100}');
  assert.deepEqual(cli(['impact']).requiredChecks, ['client']);
  assert.equal(cli(['check'], 1).results[0].status, 'missing');
  assert.equal(cli(['check','--run'], 1).results[0].status, 'failed');
  write('refund.json', '{"cents":100}');
  assert.equal(cli(['check'], 1).results[0].status, 'stale');
  const receipt = cli(['check','--run']).results[0].evidence;
  cli(['check']);
  rmSync(receipt.log);
  assert.equal(cli(['check'], 1).results[0].status, 'missing');
  write('truss/config.yaml', '{}');
  assert.equal(cli(['check'], 1).review, true);
});

test('独立审查绑定候选版本，另一工作树的目标分支前进后证据过期', t => {
  const { root, cli, git, write, commit } = fixture(t);
  const other = mkdtempSync(join(tmpdir(), 'truss-worktree-'));
  t.after(() => rmSync(other, { recursive: true, force: true }));
  git('worktree','add','-q','-b','candidate', other);
  writeFileSync(join(other,'refund.json'), '{"cents":100}');
  const args = ['check','--review','--base','main'];
  const result = cli([...args, '--run'], 1, other);
  assert.equal(result.results.at(-1).status,'missing');
  assert.match(result.nextSteps[0].fix, /--review --base 'main' --receipt/);
  write('refund.json', '{"cents":100}');
  const local = cli([...args, '--run'], 1);
  assert.equal(local.version, result.version);
  assert.deepEqual(local.executed, ['client']);
  assert.notEqual(local.results[0].evidence.log, result.results[0].evidence.log);
  write('truss/changes/example/evidence/review.json', JSON.stringify({ version: result.reviewVersion, reviewer: 'B', findings: 'verified', verdict: 'PASS' }));
  cli([...args,'--receipt',join(root,'truss/changes/example/evidence/review.json')], 0, other);
  write('refund.json','{"cents":100,"extra":1}');
  commit();
  assert.equal(cli(args, 1, other).results.at(-1).status,'stale');
  const blocked = cli([...args, '--run'], 1, other);
  assert.ok(blocked.unresolved.length);
  assert.deepEqual(blocked.nextSteps.map(s => s.action), ['update-base']);
  assert.deepEqual(blocked.executed, ['client']);
});

test('检查在包含候选规范的目录中执行，失败保留原文', t => {
  const { cli, root, write, commit } = fixture(t);
  write('truss/specs/refund.md', 'cents');
  write('truss/config.yaml', 'checks: {api: {command: [grep, cents, truss/specs/refund.md]}}\nrules: {api: {paths: ["truss/specs/**"], checks: [api]}}');
  commit();
  cli(['change','create','api','--goal','保留 cents']);
  cli(['change','stage','api','--rule','refund.md']);
  const draft = 'truss/changes/api/rules/refund.md';
  write(draft, 'cents v2');
  const args = ['check','--change','api','--run'];
  assert.deepEqual(cli(args).executed, ['api']);
  assert.deepEqual(cli(args).reused, ['api']);
  write(draft, 'amount');
  assert.equal(cli(['check','--change','api','--run'], 1).results[0].status, 'failed');
  cli(['change','publish','api'], 1);
  assert.equal(readFileSync(join(root,'truss/specs/refund.md'),'utf8'), 'cents');
});

test('首次运行声明的目标分支和复核义务跨调用持续生效', t => {
  const { root, cli, write, commit } = fixture(t);
  const config = readFileSync(join(root, 'truss/config.yaml'), 'utf8');
  write('truss/config.yaml', config.replace('    command:', '    inputs: [refund.json]\n    command:'));
  commit();
  write('refund.json', '{"cents":100}');
  cli(['change','create','risk','--goal','验收文档']);
  cli(['check','--change','risk','--review','--base','main','--run'], 1);
  const change = cli(['change','show','risk']);
  assert.equal(change.base, 'main');
  assert.equal(change.review, true);
  assert.equal(cli(['change','publish','risk'], 1).results.at(-1).status, 'missing');
});

test('检查改名后同时执行两个版本，保留原有验证义务', t => {
  const { root, cli, write } = fixture(t);
  const config = readFileSync(join(root,'truss/config.yaml'),'utf8');
  write('truss/config.yaml', config.replaceAll('client', 'legacy-client'));
  const result = cli(['check','--run'], 1);
  assert.deepEqual(result.completed, ['client', 'legacy-client']);
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.results.at(-1).id, 'independent-review');
});

test('提交代码后保留变更起点和即时检查失败的原始范围', t => {
  const { cli, write, commit } = fixture(t);
  write('package.json', JSON.stringify({ scripts: { test: 'node --version' } }));
  commit();
  cli(['change','create','refund','--goal','保持旧客户端兼容']);
  write('refund.json', '{"amount":100}');
  cli(['check','--run'], 1);
  commit();
  for (const args of [[], ['--change','refund']]) {
    const result = cli(['check','--run', ...args], 1);
    assert.ok(result.results.some(item => item.id === 'client' && item.status === 'failed'));
  }
});

test('发布登记和回执不影响复验，设计和目标变更必须重新验收', t => {
  const { cli, write } = fixture(t);
  cli(['change','create','design','--goal','处理部分退款']);
  cli(['change','stage','design','--rule','refund.md']);
  write('truss/changes/design/rules/refund.md', '# 退款\n\n退款以分为单位。');
  write('truss/changes/design/design.md', '按分计算');
  write('refund.json', '{"cents":100,"note":"design"}');
  const args = ['check','--change','design'];
  const { version } = cli([...args, '--run']);
  write('truss/changes/design/evidence/review.json', '{}');
  const published = cli(['change','publish','design']);
  assert.equal(published.evidence[0].version, version);
  assert.equal(cli(args).version, version);
  write('truss/changes/archive/' + published.archivedAs + '/design.md', '按元计算');
  assert.equal(cli(args, 1).results[0].status, 'stale');
  cli(['change','publish','design'], 1);
});

test('验收期间登记单元和修改注释保留证据，修改依赖拒绝写回且必须重跑', t => {
  const { root, cli, write, commit } = fixture(t);
  const dir = 'truss/changes/concurrent/';
  const file = dir + 'change.md';
  const read = () => readFileSync(join(root, file), 'utf8');
  write('truss/config.yaml', [
    'checks:', '  client: {command: [node, probe.cjs], inputs: [refund.json]}',
    'rules:', '  refunds: {paths: [refund.json], checks: [client]}',
  ].join('\n'));
  write('probe.cjs', [
    "const fs = require('node:fs');",
    "const file = 'truss/changes/concurrent/change.md';",
    "const current = fs.readFileSync(file, 'utf8');",
    "fs.writeFileSync(file, current.replace('goal: 并发', 'goal: 并发  # 手写注释'));",
    "const action = current.includes('evidence:') ? ['scope', 'concurrent', '--add-dep', 'a.md:b.md']",
    "  : ['stage', 'concurrent', '--unit', 'invoice', '--to', 'invoice.md'];",
    "require('node:child_process').execFileSync(process.execPath, [" + JSON.stringify(join(import.meta.dirname, '../bin/truss.mjs')) + ", 'change', ...action]);",
  ].join('\n'));
  commit();
  cli(['change', 'create', 'concurrent', '--goal', '并发']);
  write(dir + 'units/invoice/spec.md', '# 发票');
  write('refund.json', '{"cents":100}');
  const args = ['check', '--change', 'concurrent'];
  const first = cli([...args, '--run']);
  assert.match(read(), /goal: 并发  # 手写注释/);
  const saved = cli(['change', 'show', 'concurrent']);
  assert.equal(saved.units.invoice, 'invoice.md');
  assert.equal(saved.evidence[0].version, first.results[0].evidence.version);
  write(file, read().replace('units:', 'rules: {}\npublishing: false\nunits:'));
  assert.equal(cli(args).version, first.version);
  const conflict = cli([...args, '--run', '--force'], 1);
  assert.equal(conflict.errors[0].code, 'CONFLICT');
  const after = cli(['change', 'show', 'concurrent']);
  assert.deepEqual(after.artifacts, { 'a.md': { output: 'a.md', deps: ['b.md'] } });
  assert.deepEqual(after.evidence, saved.evidence);
  assert.equal(cli(args, 1).errors[0].code, 'ARTIFACT');
  write(dir + 'a.md', '结果');
  write(dir + 'b.md', '依据');
  assert.notEqual(cli(args, 1).version, first.version);
});

test('只读查询明确拒绝临时增加变更约束，执行后持久绑定', t => {
  const { cli, write } = fixture(t);
  cli(['change','create','risk','--goal','验收']);
  write('refund.json', '{"cents":100}');
  const args = ['check','--change','risk'];
  const original = cli(['change','show','risk']);
  for (const change of [['--review'], ['--base','main']]) {
    const result = cli([...args, ...change], 1);
    assert.equal(result.errors[0].code, 'READ_ONLY');
    assert.match(result.errors[0].fix, /--run/);
  }
  assert.equal(cli(['change','show','risk']).revision, original.revision);
  cli([...args,'--review','--run'], 1);
  assert.equal(cli([...args,'--run'], 1).review, true);
});
