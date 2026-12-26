import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';

function fixture(t, refund = '{"cents": 100}') {
  const root = mkdtempSync(join(tmpdir(), 'pmcoder-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root });
  git('init', '-q', '-b', 'main');
  const write = (name, text) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const cli = (args, code = 0, cwd = root) => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '../bin/pmcoder.mjs'), ...args], { cwd, encoding: 'utf8' });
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
  write('.pmcoder/config.yaml', [
    'checks:',
    '  client:',
    `    command: [node, -e, "process.exit(Number(require('./refund.json').cents !== 100))"]`,
    'rules:',
    '  refunds:',
    '    paths: [refund.json, .pmcoder/specs/**]',
    '    checks: [client]',
  ].join('\n'));
  commit();
  return { root, cli, write, git, commit };
}

test('受管入口替换软链时保留旧路径影响并跟踪新文件的变化', t => {
  const { root, cli, write, commit } = fixture(t);
  const entry = '.agents/skills/pmcoder';
  mkdirSync(join(root, dirname(entry)), { recursive: true });
  symlinkSync('../../skills/pmcoder', join(root, entry));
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
  cli(['task','create','risk','--goal','核对退款','--review']);
  write('refund.json', '{"cents":100}');
  const args = ['check','--task','risk'];
  const receipt = '.pmcoder/tasks/risk/evidence/review.json';
  const approve = version => write(receipt, JSON.stringify({ version, reviewer: 'B', verdict: 'PASS', findings: '已核对退款' }));
  const first = cli([...args,'--run'], 1);
  approve(first.reviewVersion);
  cli([...args,'--receipt',receipt]);
  const next = cli([...args,'--run'], 1);
  assert.equal(first.version, next.version);
  assert.equal(cli([...args,'--receipt',receipt], 1).errors[0].code, 'STALE_REVIEW');
  assert.notEqual(first.reviewVersion, next.reviewVersion);
  assert.equal(cli(args, 1).reviewVersion, next.reviewVersion);
  approve(next.reviewVersion);
  cli([...args,'--receipt',receipt]);
  cli(['task','finish','risk']);
  cli(args);
});

test('无效基线不会创建任务或污染已有任务的约束', t => {
  const { cli, write } = fixture(t);
  const create = ['task','create','base','--goal','核对分支'];
  assert.equal(cli([...create,'--base','typo'], 1).errors[0].code, 'BASE');
  const original = cli(create);
  write('refund.json', '{"cents":100}');
  const args = ['check','--task','base','--run'];
  assert.equal(cli([...args,'--review','--base','typo'], 1).errors[0].code, 'BASE');
  assert.equal(cli(['task','show','base']).revision, original.revision);
  cli([...args,'--base','main']);
  assert.equal(cli(['task','show','base']).base, 'main');
});

test('限定 inputs 的检查复用无关变更前的证据，关联契约和设计仍参与验收', t => {
  const { cli, write, commit } = fixture(t);
  write('.pmcoder/config.yaml', [
    'checks:',
    '  client: {command: [node, --version], inputs: [refund.json]}',
    '  docs: {command: [node, --version], inputs: ["docs/**"]}',
    'rules:',
    '  refund: {paths: [refund.json], contracts: [api.json], checks: [client]}',
    '  docs: {paths: ["docs/**"], checks: [docs]}',
  ].join('\n'));
  commit();
  cli(['task','create','scope','--goal','核对契约']);
  write('refund.json', '{"cents":100}');
  write('api.json', '{}');
  const args = ['check','--task','scope'];
  cli([...args,'--run']);
  write('notes.md', '说明');
  cli(args);
  write('docs/help.md', '用法');
  assert.deepEqual(cli(args, 1).completed, ['client']);
  write('api.json', '{"cents":100}');
  assert.equal(cli(args, 1).results[0].status, 'stale');
  cli([...args,'--run']);
  write('.pmcoder/tasks/scope/design.md', '按分计算');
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
  write('.pmcoder/config.yaml', '{}');
  assert.equal(cli(['check'], 1).review, true);
});

test('任务草稿隔离，验收后发布，重试幂等且阻止并行覆盖', t => {
  const { cli, write, root } = fixture(t);
  const dest = join(root, '.pmcoder/specs/refund.md');
  for (const id of ['a', 'b']) {
    cli(['task','create',id,'--goal','确认退款规则']);
    cli(['task','stage',id,'--spec','refund.md']);
    write('.pmcoder/tasks/' + id + '/specs/refund.md', '# refund ' + id);
    cli(['task','finish',id], 1);
    cli(['check','--task',id,'--run']);
  }
  assert.equal(existsSync(dest), false);
  assert.equal(cli(['context','--source','spec']).total, 0);
  assert.equal(cli(['task','finish','a']).status, 'done');
  cli(['task','finish','a']);
  assert.equal(cli(['task','finish','b'], 1).errors[0].code, 'CONFLICT');
  assert.equal(readFileSync(dest,'utf8'), '# refund a');
  assert.equal(cli(['context','--source','spec']).total, 1);
});

test('独立审查绑定候选版本，另一工作树的目标分支前进后证据过期', t => {
  const { root, cli, git, write, commit } = fixture(t);
  const other = mkdtempSync(join(tmpdir(), 'pmcoder-worktree-'));
  t.after(() => rmSync(other, { recursive: true, force: true }));
  git('worktree','add','-q','-b','candidate', other);
  writeFileSync(join(other,'refund.json'), '{"cents":100}');
  const args = ['check','--review','--base','main'];
  const result = cli([...args, '--run'], 1, other);
  assert.equal(result.results.at(-1).status,'missing');
  write('.pmcoder/tasks/example/review.json', JSON.stringify({ version: result.reviewVersion, reviewer: 'B', findings: 'verified', verdict: 'PASS' }));
  cli([...args,'--receipt',join(root,'.pmcoder/tasks/example/review.json')], 0, other);
  write('refund.json','{"cents":100,"extra":1}');
  commit();
  assert.equal(cli(args, 1, other).results.at(-1).status,'stale');
  assert.ok(cli([...args, '--run'], 1, other).unresolved.length);
});

test('检查在包含候选规范的目录中执行，失败保留原文', t => {
  const { cli, root, write, commit } = fixture(t);
  write('.pmcoder/specs/refund.md', 'cents');
  write('.pmcoder/config.yaml', 'checks: {api: {command: [grep, cents, .pmcoder/specs/refund.md]}}\nrules: {api: {paths: [".pmcoder/specs/**"], checks: [api]}}');
  commit();
  cli(['task','create','api','--goal','保留 cents']);
  cli(['task','stage','api','--spec','refund.md']);
  const draft = '.pmcoder/tasks/api/specs/refund.md';
  write(draft, '---\nstatus: draft\n---\ncents');
  assert.equal(cli(['check','--task','api','--run'], 1).errors[0].code,'SPEC');
  write(draft, 'amount');
  assert.equal(cli(['check','--task','api','--run'], 1).results[0].status, 'failed');
  cli(['task','finish','api'], 1);
  assert.equal(readFileSync(join(root,'.pmcoder/specs/refund.md'),'utf8'), 'cents');
});

test('首次运行声明的目标分支和复核义务跨调用持续生效', t => {
  const { root, cli, write, commit } = fixture(t);
  const config = readFileSync(join(root, '.pmcoder/config.yaml'), 'utf8');
  write('.pmcoder/config.yaml', config.replace('    command:', '    inputs: [refund.json]\n    command:'));
  commit();
  write('refund.json', '{"cents":100}');
  cli(['task','create','risk','--goal','验收文档']);
  cli(['check','--task','risk','--review','--base','main','--run'], 1);
  const task = cli(['task','show','risk']);
  assert.equal(task.base, 'main');
  assert.equal(task.review, true);
  assert.equal(cli(['task','finish','risk'], 1).results.at(-1).status, 'missing');
});

test('检查改名后同时执行两个版本，保留原有验证义务', t => {
  const { root, cli, write } = fixture(t);
  const config = readFileSync(join(root,'.pmcoder/config.yaml'),'utf8');
  write('.pmcoder/config.yaml', config.replaceAll('client', 'legacy-client'));
  const result = cli(['check','--run'], 1);
  assert.deepEqual(result.completed, ['client', 'legacy-client']);
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.results.at(-1).id, 'independent-review');
});

test('提交代码后保留任务起点和即时检查失败的原始范围', t => {
  const { cli, write, commit } = fixture(t);
  write('package.json', JSON.stringify({ scripts: { test: 'node --version' } }));
  commit();
  cli(['task','create','refund','--goal','保持旧客户端兼容']);
  write('refund.json', '{"amount":100}');
  cli(['check','--run'], 1);
  commit();
  for (const args of [[], ['--task','refund']]) {
    const result = cli(['check','--run', ...args], 1);
    assert.ok(result.results.some(item => item.id === 'client' && item.status === 'failed'));
  }
});

test('结项状态和回执不影响复验，设计和目标变更必须重新验收', t => {
  const { cli, write } = fixture(t);
  cli(['task','create','design','--goal','处理部分退款']);
  cli(['task','stage','design','--spec','refund.md']);
  write('.pmcoder/tasks/design/specs/refund.md', '退款');
  write('.pmcoder/tasks/design/design.md', '按分计算');
  const args = ['check','--task','design'];
  const { version } = cli([...args, '--run']);
  write('.pmcoder/tasks/design/evidence/review.json', '{}');
  const finished = cli(['task','finish','design']);
  assert.equal(finished.verified, version);
  assert.equal(cli(args).version, version);
  write('.pmcoder/tasks/design/design.md', '按元计算');
  assert.equal(cli(args, 1).results[0].status, 'stale');
  cli(['task','finish','design'], 1);
});

test('只读查询明确拒绝临时增加任务约束，执行后持久绑定', t => {
  const { cli, write } = fixture(t);
  cli(['task','create','risk','--goal','验收']);
  write('refund.json', '{"cents":100}');
  const args = ['check','--task','risk'];
  const original = cli(['task','show','risk']);
  for (const change of [['--review'], ['--base','main']]) {
    const result = cli([...args, ...change], 1);
    assert.equal(result.errors[0].code, 'READ_ONLY');
    assert.match(result.errors[0].fix, /--run/);
  }
  assert.equal(cli(['task','show','risk']).revision, original.revision);
  cli([...args,'--review','--run'], 1);
  assert.equal(cli([...args,'--run'], 1).review, true);
});

test('冲突解决需指明看到的原文版本，保留合并后草稿并重新验证', t => {
  const { cli, write, root } = fixture(t);
  const stage = ['task','stage','merge','--spec','refund.md'];
  const verify = ['check','--task','merge'];
  cli(['task','create','merge','--goal','合并']);
  cli(stage);
  write('.pmcoder/tasks/merge/specs/refund.md', 'b');
  cli([...verify,'--run']);
  write('.pmcoder/specs/refund.md', 'a');
  const { current } = cli(stage);
  assert.ok(current);
  write('.pmcoder/tasks/merge/specs/refund.md', 'a+b');
  cli([...stage,'--refresh','outdated'], 1);
  cli([...stage,'--refresh',current]);
  cli(['task','finish','merge'], 1);
  cli([...verify,'--run']);
  cli(['task','finish','merge']);
  assert.equal(readFileSync(join(root,'.pmcoder/specs/refund.md'),'utf8'),'a+b');
});
