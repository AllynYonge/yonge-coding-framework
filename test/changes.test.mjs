import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { parse, stringify } from 'yaml';

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'truss-change-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root });
  git('init', '-q', '-b', 'main');
  const home = join(root, '.git', 'home');
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const write = (name, text) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const cli = (args, code = 0, cwd = root) => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '../bin/truss.mjs'), ...args], { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, code, r.stdout + r.stderr);
    const output = JSON.parse(r.stdout);
    assert.equal(output.ok, code === 0);
    return output;
  };
  const commit = () => {
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture');
  };
  write('refund.json', '{"cents": 100}');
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
  return { root, home, cli, write, git, commit };
}

test('计划提示依赖整体验收的复选框，保留独立集成任务和已归档计划的可读性', t => {
  const { cli, write, root } = fixture(t);
  write('plan.md', [
    '- [ ] 1. 验证退款接口与余额同步',
    '  验证：npm test -- refund',
    '- [ ] 2. 运行 `truss check --change refund --run`，停在 `publishable`',
    '',
    '## 验证',
    'truss check --change refund --run',
  ].join('\n'));
  const report = cli(['tool', 'plan', 'check-plan', root]);
  assert.equal(report.total, 2);
  assert.deepEqual(report.warnings.map(w => [w.code, w.where]), [['ACCEPTANCE_TASK', 'plan.md:3']]);
});

test('按名接续只解析目标，缺失、归档和同名冲突不会误选其他变更', t => {
  const { cli, write, root } = fixture(t);
  for (const name of ['refund', 'refund-api']) {
    cli(['change', 'create', name, '--goal', '退款', '--schema', 'auto']);
  }
  assert.equal(cli(['change', 'list']).active.length, 2);
  const show = name => ['change', 'show', name];
  assert.equal(cli(show('unknown'), 1).errors[0].code, 'MISSING');
  assert.equal(existsSync(join(root, 'truss/changes/unknown')), false);
  write('truss/changes/refund-api/change.md', '---\nbroken: [\n---');
  const current = cli(show('refund'));
  assert.equal(current.name, 'refund');
  assert.equal(current.nextAction, 'define-schema');
  write('truss/changes/archive/2025-01-01-history/change.md', '---\ngoal: 历史\n---');
  assert.equal(cli(show('history')).state, 'archived');
  write('truss/changes/archive/2025-01-01-refund/change.md', '---\ngoal: 另一笔退款\n---');
  assert.equal(cli(show('refund'), 1).errors[0].code, 'CONFLICT');
});

test('项目默认与单次选择分别生成独立快照，发布后仍可追溯', t => {
  const { root, cli, write, commit } = fixture(t);
  cli(['change', 'create', 'earlier', '--goal', '已有变更']);
  assert.equal(cli(['init']).schema, 'auto');
  assert.equal(cli(['change', 'show', 'earlier']).state, 'planning');
  const config = readFileSync(join(root, 'truss/config.yaml'), 'utf8');
  assert.match(config, /client:/);
  write('truss/schemas/feature.yaml', 'plan.md: [api.md]\napi.md: [proposal.md]\n');
  write('truss/config.yaml', config.replace('schema: auto', 'schema: feature'));
  assert.equal(cli(['init']).schema, 'feature');
  commit();
  const create = ['change', 'create', 'refund', '--goal', '退款'];
  assert.equal(cli([...create, '--schema', 'default']).schema, 'default');
  assert.equal(cli(['change', 'create', 'order', '--goal', '下单']).schema, 'feature');
  write('truss/schemas/feature.yaml', 'design.md: []\n');
  assert.deepEqual(cli(['change', 'show', 'order']).dependencies.batches, [['proposal.md'], ['api.md'], ['plan.md']]);
  assert.equal(cli(['change', 'publish', 'refund'], 1).errors[0].code, 'ARTIFACT');
  write('truss/changes/refund/plan.md', '- [x] 1. 退款验证\n');
  write('refund.json', '{"cents":100}');
  cli(['check', '--change', 'refund', '--run']);
  cli(['change', 'publish', 'refund']);
  assert.equal(cli(['change', 'list']).archived[0].schema, 'default');
  const archived = cli(['change', 'show', 'refund']);
  assert.equal(archived.state, 'archived');
  assert.deepEqual(archived.artifacts, { plan: { output: 'plan.md', deps: [], required: true, skill: 'truss-plan' } });
  assert.deepEqual(archived.files, ['change.md', 'plan.md']);
  assert.equal(archived.publishing, undefined);
  assert.equal(archived.evidence[0].id, 'client');
  const order = 'truss/changes/order/change.md';
  assert.equal(existsSync(join(root, 'truss/changes/order/artifacts.yaml')), false);
  write(order, readFileSync(join(root, order), 'utf8').replace('artifacts:', 'missing:'));
  assert.equal(cli(['change', 'publish', 'order'], 1).errors[0].code, 'ARTIFACT');
});

test('同一模板按目标选择产物，范围调整保留自定义依赖并使已有证据过期', t => {
  const { root, cli, write, commit } = fixture(t);
  cli(['init']);
  commit();
  const create = (id, include) => cli(['change', 'create', id, '--goal', id, '--schema', 'default', '--include', include]);
  create('ui', 'prototype');
  create('refund', 'proposal,api,data-model');
  const show = name => cli(['change', 'show', name]);
  const ui = show('ui');
  assert.deepEqual(ui.dependencies.batches, [['prototype.html'], ['plan.md']]);
  assert.equal(ui.dependencies.items.find(item => item.id === 'prototype').skill, 'truss-design');
  assert.ok(ui.candidates.api.when);
  assert.deepEqual(Object.keys(ui.artifacts).sort(), ['plan', 'prototype']);
  assert.deepEqual(ui.artifacts.plan.deps, ['prototype.html']);
  assert.doesNotMatch(readFileSync(ui.file, 'utf8'), /artifactPolicy|autoSchema|candidates:|when:|after:|requires:|api\.md/);
  assert.deepEqual(show('refund').dependencies.batches, [['proposal.md'], ['api.md', 'data-model.md'], ['plan.md']]);
  const dir = 'truss/changes/ui/';
  write(dir + 'prototype.html', '<p>页面</p>');
  write(dir + 'review.md', '验收条件');
  cli(['change', 'scope', 'ui', '--add-dep', 'plan.md:review.md']);
  write(dir + 'plan.md', '- [x] 1. 核实页面\n');
  write('refund.json', '{"cents":100}');
  cli(['check', '--change', 'ui', '--run']);
  assert.equal(show('ui').state, 'publishable');
  const scope = ['change', 'scope', 'ui'];
  cli([...scope, '--remove-dep', 'plan.md:review.md']);
  assert.equal(show('ui').acceptance.checks[0].status, 'stale');
  cli([...scope, '--add-dep', 'plan.md:review.md']);
  assert.equal(show('ui').state, 'publishable');
  cli([...scope, '--include', 'api', '--exclude', 'prototype']);
  assert.deepEqual(show('ui').dependencies.batches, [['api.md'], ['plan.md']]);
  assert.ok(existsSync(join(root, dir, 'prototype.html')));
  write(dir + 'api.md', '# 接口');
  const updated = show('ui');
  assert.ok(updated.dependencies.items.some(item => item.file === 'review.md'));
  assert.equal(updated.acceptance.checks[0].status, 'stale');
  assert.equal(cli([...scope, '--exclude', 'plan'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  write(dir + 'change.md', readFileSync(join(root, dir, 'change.md'), 'utf8').replace(/\nartifacts:[\s\S]*?\n---/, '\nartifacts: {}\n---'));
  assert.equal(cli(['change', 'publish', 'ui'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
});

test('文件依赖支持重复参数、组合调整与原子拒绝，路径映射无需产物 ID', t => {
  const { cli, write } = fixture(t);
  assert.match(cli(['--help']).scope, /--add-dep.*--remove-dep/);
  write('truss/schemas/local.yaml', 'plan.md: [api.md]\n');
  cli(['change', 'create', 'local', '--schema', 'local', '--goal', '计划']);
  const scope = ['change', 'scope', 'local'];
  const show = () => cli(['change', 'show', 'local']);
  cli([...scope, '--add-dep', 'plan.md:api.md', '--add-dep', 'api.md:notes.md']);
  assert.deepEqual(show().dependencies.batches, [['notes.md'], ['api.md'], ['plan.md']]);
  const before = readFileSync(show().file, 'utf8');
  for (const [value, code] of [['notes.md:plan.md', 'ARTIFACT_CYCLE'], ['x:../y', 'PATH'],
    ['x:change.md', 'SCHEMA'], ['x', 'ARGUMENT']]) {
    assert.equal(cli([...scope, '--add-dep', 'api.md:extra.md',
      '--add-dep', value], 1).errors[0].code, code);
  }
  assert.equal(readFileSync(show().file, 'utf8'), before);
  cli([...scope, '--remove-dep', 'api.md:notes.md', '--add-dep', 'api.md:review.md']);
  assert.deepEqual(show().artifacts, {
    'plan.md': { output: 'plan.md', deps: ['api.md'] }, 'api.md': { output: 'api.md', deps: ['review.md'] },
  });
  cli([...scope, '--remove-dep', 'plan.md:api.md']);
  assert.deepEqual(show().artifacts['plan.md'].deps, []);
  assert.equal(cli([...scope, '--include', 'plan'], 1).errors[0].code, 'SCHEMA');
  assert.deepEqual(show().files, ['change.md']);
  cli(['change', 'create', 'feature', '--schema', 'feature', '--goal', '功能']);
  const feature = ['change', 'scope', 'feature'];
  assert.equal(cli([...feature, '--remove-dep', 'plan.md:testcase.md'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  cli([...feature, '--include', 'api', '--add-dep', 'api.md:review.md']);
  assert.deepEqual(cli(['change', 'show', 'feature']).artifacts.api.deps, ['review.md', 'proposal.md']);
});

test('调整依赖只更新目标键，保留行内和缩进映射的排版及正文', t => {
  const { cli, write, root } = fixture(t);
  const file = 'truss/changes/layout/change.md';
  const mapping = '{a: {output: a, deps: []}}';
  for (const header of ["{goal:   '目标', artifacts: " + mapping + "} # 备注", "  goal:   '目标'  # 备注\n\n\n  artifacts: " + mapping]) {
    const body = '\n# 标题\n\n---\n示例  ';
    write(file, '---\n' + header + '\n---\n' + body);
    cli(['change', 'scope', 'layout', '--add-dep', 'a:b']);
    cli(['change', 'stage', 'layout', '--rule', 'review.md']);
    const raw = readFileSync(join(root, file), 'utf8');
    assert.ok(raw.includes("goal:   '目标'"));
    assert.ok(raw.includes('# 备注'));
    if (header.startsWith('  ')) assert.ok(raw.includes('# 备注\n\n\n  artifacts:'));
    const change = cli(['change', 'show', 'layout']);
    assert.deepEqual(change.artifacts, { a: { output: 'a', deps: ['b'] } });
    assert.deepEqual(change.rules, { 'review.md': null });
    assert.equal(change.body, body);
  }
});

test('YAML 错误按 change.md 实际行列定位，批量查询隔离损坏的记录', t => {
  const { cli, write } = fixture(t);
  write('truss/changes/broken/change.md', '---\ngoal: ok\nartifacts:\n  x: [a, }\n---\n正文');
  const error = cli(['change', 'show', 'broken'], 1).errors[0];
  assert.equal(error.code, 'YAML');
  assert.match(error.message, /broken\/change\.md:4:10.*line 4, column 10/);
  assert.match(error.fix, /缩进/);
  assert.deepEqual(cli(['change', 'list']).active[0].errors[0], error);
});

test('历史记录只供追溯，缺少内联清单时拒绝验收，独立文件不参与产物解析', t => {
  const { root, cli, write } = fixture(t);
  const definition = { artifacts: { note: { output: 'note.md', reason: '记录', consumer: '评审' } }, decisions: {} };
  const files = { 'note.md': [] };
  for (const auto of [false, true]) {
    const schema = auto ? 'auto' : 'local';
    const config = auto ? { auto } : { artifactPolicy: { note: { output: 'note.md', required: true } } };
    const header = '---\n' + stringify({ goal: '兼容', schema, ...config }) + '---\n';
    const legacy = stringify(auto ? { definition, registry: {}, files } : files);
    for (const prefix of ['', 'archive/2026-01-01-']) {
      const name = schema + (prefix ? '-history' : '');
      const dir = 'truss/changes/' + prefix + name + '/';
      write(dir + 'change.md', header);
      write(dir + 'artifacts.yaml', legacy);
      const result = cli(['change', 'show', name], prefix ? 0 : 1);
      if (prefix) assert.equal(result.state, 'archived');
      assert.equal(result.errors[0].code, 'ARTIFACT');
      assert.equal(result.dependencies, undefined);
      assert.equal(cli(['check', '--change', name], 1).errors[0].code, 'ARTIFACT');
      assert.equal(readFileSync(join(root, dir, 'change.md'), 'utf8'), header);
      assert.equal(readFileSync(join(root, dir, 'artifacts.yaml'), 'utf8'), legacy);
    }
  }
  cli(['change', 'create', 'fresh', '--goal', '验证']);
  write('truss/changes/fresh/artifacts.yaml', 'broken: [');
  assert.deepEqual(cli(['change', 'show', 'fresh']).artifacts, {});
  const list = cli(['change', 'list']);
  assert.deepEqual(list.active.map(item => item.state), ['blocked', 'planning', 'blocked']);
  assert.deepEqual(list.archived.map(item => item.state), ['archived', 'archived']);
});

test('Auto 修订仅绑定产物和判断，登记、排版与证据保留', t => {
  const { cli, write, root } = fixture(t);
  const dir = 'truss/changes/auto/';
  const file = dir + 'change.md';
  const read = () => readFileSync(join(root, file), 'utf8');
  cli(['change', 'create', 'auto', '--schema', 'auto', '--goal', '修订']);
  const draft = 'artifacts: {note: {output: note.md, reason: 记录, consumer: 评审}}';
  write('draft.yaml', draft);
  const apply = ['change', 'schema', 'auto', '--file', 'draft.yaml'];
  const first = cli(apply);
  const body = '\r\n# 正文  \r\n\r\n---\r\n末行';
  const goal = "# 手写说明\n\ngoal:   '修订'   # 保留\n\n";
  write(file, read().replace('goal: 修订', goal).replace('note.md', 'note.md # 注释')
    .replace('artifacts:', 'evidence: [{id: old}]\nartifacts:').replaceAll('\n', '\r\n') + body);
  cli(['change', 'stage', 'auto', '--rule', 'a.md']);
  assert.equal(cli(['change', 'show', 'auto']).schemaRevision, first.schemaRevision);
  write('draft.yaml', draft.replace('记录', '调整'));
  cli([...apply, '--revision', first.schemaRevision]);
  const result = cli(['change', 'show', 'auto']);
  assert.equal(result.artifacts.note.reason, '调整');
  assert.deepEqual(result.rules, { 'a.md': null });
  assert.deepEqual(result.evidence, [{ id: 'old' }]);
  assert.ok(read().includes(goal.replaceAll('\n', '\r\n')));
  assert.equal(result.body, body);
});

test('内置预设可直接创建，项目定制在重复初始化和续做时保留', t => {
  const { cli, write } = fixture(t);
  assert.equal(cli(['change', 'create', 'simple', '--schema', 'default', '--goal', '计划']).artifacts.plan.output, 'plan.md');
  const expected = {
    feature: ['proposal.md', 'testcase.md', 'plan.md'],
    'api-change': ['api.md', 'testcase.md'],
    'ui-change': ['prototype.html', 'testcase.md'],
    'data-migration': ['data-model.md', 'testcase.md', 'plan.md'],
    bugfix: ['testcase.md'],
  };
  const { presets } = cli(['change', 'schema']);
  for (const [name, outputs] of Object.entries(expected)) {
    assert.ok(presets[name].when);
    cli(['change', 'create', name, '--schema', name, '--goal', presets[name].when]);
    assert.deepEqual(cli(['change', 'show', name]).dependencies.batches.flat(), outputs);
  }
  cli(['init']);
  write('truss/schemas/bugfix.yaml', 'when: 团队复现记录\nartifacts: {report: {output: report.md, required: true}}');
  cli(['init']);
  assert.equal(cli(['change', 'schema']).presets.bugfix.when, '团队复现记录');
  const active = cli(['change', 'show', 'bugfix']);
  assert.deepEqual(active.dependencies.batches, [['testcase.md']]);
  assert.equal(active.candidates.report.required, true);
  assert.equal(active.nextAction, 'scope');
  assert.equal(cli(['check', '--change', 'bugfix'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  cli(['change', 'scope', 'bugfix', '--include', 'report']);
  assert.deepEqual(cli(['change', 'show', 'bugfix']).dependencies.batches, [['testcase.md', 'report.md']]);
});

test('生命周期仅在可验收时调用一次检查，保留内部结果供调度', async t => {
  const { status } = await import('../lib/lifecycle.mjs');
  const { root, write } = fixture(t);
  const change = { dir: 'truss/changes/search', artifacts: { plan: { output: 'plan.md', deps: [] } } };
  write(change.dir + '/change.md', '搜索');
  const gate = { ok: true, results: [], nextSteps: [] };
  const verify = t.mock.fn(async () => gate);
  assert.equal((await status({ root }, change, verify)).state, 'blocked');
  assert.equal(verify.mock.callCount(), 0);
  write(change.dir + '/plan.md', '- [x] 1. 验证搜索\n');
  const ready = await status({ root }, change, verify);
  assert.equal(verify.mock.callCount(), 1);
  assert.equal(ready.state, 'publishable');
  assert.equal(ready.gate, gate);
});

test('缺计划和修计划仍在规划，发布中断只需恢复', t => {
  const { cli, write } = fixture(t);
  cli(['init', '--host', 'codex', '--skills', 'faster-100x']);
  cli(['change', 'create', 'search', '--goal', '提速', '--schema', 'feature']);
  const dir = 'truss/changes/search/';
  write(dir + 'proposal.md', '搜索');
  write(dir + 'testcase.md', '计时');
  const show = () => cli(['change', 'show', 'search']);
  const blocked = cli(['check', '--change', 'search'], 1);
  assert.equal(blocked.phase, 'planning');
  assert.deepEqual(blocked.suggestedSkills, show().suggestedSkills);
  for (const action of ['complete-artifacts', 'repair-plan']) {
    if (action === 'repair-plan') write(dir + 'plan.md', '- [ ] 1. 提速\n  依赖：2\n');
    const result = show();
    assert.deepEqual([result.state, result.nextAction, result.phase], ['blocked', action, 'planning']);
    assert.deepEqual(result.suggestedSkills.map(item => item.skill), ['faster-100x']);
  }
  write(dir + 'change.md', '---\ngoal: 搜索\npublishing: true\n---\n');
  const result = show();
  assert.deepEqual([result.state, result.phase, result.suggestedSkills], ['interrupted', null, []]);
});

test('只推荐指定宿主的入口，项目声明在阶段筛选前覆盖全局声明', t => {
  const { cli, write, home } = fixture(t);
  cli(['change', 'create', 'refund', '--goal', '退款']);
  const show = host => cli(['change', 'show', 'refund', '--host', host]);
  assert.equal(cli(['change', 'show', 'refund', '--host', 'other'], 1).errors[0].code, 'HOST');
  const file = 'team/SKILL.md';
  const skill = (stage, when) => '---\nname: team\nmetadata:\n  attach: {stages: [' + stage + '], when: ' + when + '}\n---\n核实';
  const globalDir = join(home, '.pi/agent/skills');
  mkdirSync(join(globalDir, 'team'), { recursive: true });
  writeFileSync(join(globalDir, file), skill('planning', '全局'));
  write('.claude/skills/' + file, skill('planning', '其他宿主'));
  assert.deepEqual(show('codex').suggestedSkills, []);
  assert.deepEqual(show('pi').suggestedSkills, [{
    skill: 'team', when: '全局', host: 'pi', scope: 'global', source: join(globalDir, file),
    reasons: ['stage'],
  }]);
  const local = '.pi/skills/' + file;
  write(local, skill('implementing', '项目'));
  assert.deepEqual(show('pi').suggestedSkills, []);
  write(local, skill('planning', '项目'));
  assert.equal(show('pi').suggestedSkills[0].source, local);
  write(local, skill('other', '无效'));
  const invalid = show('pi');
  assert.deepEqual(invalid.suggestedSkills, []);
  assert.equal(invalid.suggestionErrors[0].source, local);
});

test('宿主未指定时按项目入口去重并提示核实来源', t => {
  const { cli, write } = fixture(t);
  cli(['change', 'create', 'refund', '--goal', '退款']);
  const show = () => cli(['change', 'show', 'refund']);
  assert.deepEqual(show().suggestedSkills, []);
  cli(['init', '--host', 'codex', '--skills', 'faster-100x,mistake-to-guard', '--link']);
  cli(['init', '--host', 'pi', '--skills', 'faster-100x,halve-codebase']);
  const source = '.opencode/skills/team/SKILL.md';
  write(source, '---\nname: team\nmetadata:\n  attach: {stages: [implementing], when: 核对退款}\n---\n查退款');
  const names = () => show().suggestedSkills.map(item => item.skill).sort();
  assert.deepEqual(names(), ['faster-100x', 'halve-codebase']);
  write('truss/changes/refund/plan.md', '- [ ] 1. 核对金额\n');
  assert.deepEqual(names(), ['faster-100x', 'team']);
  assert.deepEqual(show().suggestedSkills.find(item => item.skill === 'team'), {
    skill: 'team', when: '核对退款', source, host: 'opencode', scope: 'project', needsHostCheck: true,
    reasons: ['stage'],
  });
  write('truss/changes/refund/plan.md', '- [x] 1. 核对金额\n');
  write('refund.json', '{"cents":100}');
  assert.deepEqual(names(), ['halve-codebase', 'mistake-to-guard']);
  cli(['check', '--change', 'refund', '--run']);
  assert.equal(show().state, 'publishable');
  assert.deepEqual(names(), ['mistake-to-guard']);
});

test('项目挂载声明错误可定位，不阻塞接续或其他技能', t => {
  const { cli, write } = fixture(t);
  cli(['change', 'create', 'refund', '--goal', '退款']);
  const invalid = [
    { stages: ['archived'], when: '归档' }, { stages: [], when: '阶段' },
    { stages: ['planning', 'planning'], when: '重复' }, { stages: ['planning'], when: '  ' },
    { stages: ['planning'], when: '多余', extra: true }, { stages: 'planning' },
  ];
  for (const [i, attach] of invalid.entries()) {
    write('.claude/skills/team-' + i + '/SKILL.md', '---\n' + stringify({ name: 'team-' + i, metadata: { attach } }) + '---\n核验');
  }
  write('.agents/skills/a/SKILL.md', '---\nname: a\nmetadata: {attach: {stages: [planning], when: 退款}}\n---\n退款');
  const result = cli(['change', 'show', 'refund']);
  assert.equal(result.state, 'planning');
  assert.deepEqual(result.suggestedSkills.map(item => item.skill), ['a']);
  assert.equal(result.suggestionErrors.length, invalid.length);
  assert.ok(result.suggestionErrors.every(error => error.source.includes('team-') && error.message.includes('metadata.attach')));
});

test('项目技能同名产物由 Agent 选来源，模板与快照跟随选定的实例', t => {
  const { cli, write, root } = fixture(t);
  const source = '.agents/skills/team/SKILL.md';
  write(source, '---\nname: team\nmetadata:\n  artifacts:\n    api: {output: rpc.md, template: example.md}\n---\n团队契约');
  write('.agents/skills/team/example.md', 'RPC');
  const created = cli(['change', 'create', 'rpc', '--schema', 'auto', '--goal', '双协议']);
  assert.equal(created.registry.api.length, 2);
  const apply = ['change', 'schema', 'rpc', '--file', 'draft.yaml'];
  write('draft.yaml', 'artifacts: {one: {type: api, reason: 契约, consumer: 前端}}');
  assert.equal(cli(apply, 1).errors[0].code, 'ARTIFACT_SOURCE');
  write('draft.yaml', ['artifacts:', '  one: {type: api, source: ' + source + ', reason: RPC, consumer: 服务}',
    '  two: {type: api, skill: truss-api-data, reason: HTTP, consumer: 前端}'].join('\n'));
  cli(apply);
  write(source, '---\nname: team\n---\n其他用途');
  const { dependencies, artifacts, schemaRevision } = cli(['change', 'show', 'rpc']);
  assert.deepEqual(dependencies.batches, [['rpc.md', 'api.md']]);
  assert.equal(dependencies.items[0].templatePath, join(root, '.agents/skills/team/example.md'));
  assert.equal(artifacts.one.source, source);
  assert.notEqual(artifacts.two.source, source);
  write('draft.yaml', stringify({ artifacts }));
  assert.equal(cli([...apply, '--revision', schemaRevision]).schemaRevision, schemaRevision);
});

test('Auto 从目标接续到自由产物，修订使证据过期，归档保留决定', t => {
  const { cli, write, commit, root } = fixture(t);
  cli(['init']);
  commit();
  const created = cli(['change', 'create', 'perf', '--goal', '追踪退款查询性能']);
  assert.equal(created.nextAction, 'define-schema');
  assert.equal(created.registry.api.skill, 'truss-api-data');
  assert.equal(cli(['change', 'list']).active[0].nextAction, 'define-schema');
  const show = () => cli(['change', 'show', 'perf']);
  const check = ['check', '--change', 'perf', '--run'];
  const publish = ['change', 'publish', 'perf'];
  for (const args of [check, publish]) assert.equal(cli(args, 1).errors[0].code, 'SCHEMA_REQUIRED');
  const dir = 'truss/changes/perf/';
  const apply = ['change', 'schema', 'perf', '--file', dir + 'evidence/draft.yaml'];
  const draft = 'artifacts:\n  report: {output: benchmark.md, reason: 量化耗时, consumer: 审查者}\n';
  write(dir + 'evidence/draft.yaml', draft);
  const first = cli(apply);
  const stored = () => parse(readFileSync(join(root, dir, 'change.md'), 'utf8').split('\n---')[0]);
  assert.deepEqual(Object.keys(stored()).sort(), ['artifacts', 'goal', 'review', 'schema', 'start']);
  assert.deepEqual(stored().artifacts, { report: {
    output: 'benchmark.md', deps: [], required: true, reason: '量化耗时', consumer: '审查者',
  } });
  assert.deepEqual(show().artifacts, stored().artifacts);
  assert.equal(existsSync(join(root, dir, 'artifacts.yaml')), false);
  assert.equal(show().nextAction, 'complete-artifacts');
  assert.equal(cli(check, 1).errors[0].code, 'ARTIFACT');
  write(dir + 'benchmark.md', 'P95 20ms');
  write('refund.json', '{"cents":100}');
  cli(check);
  assert.equal(show().nextAction, 'publish');
  const revise = [...apply, '--revision', first.schemaRevision];
  write(dir + 'evidence/draft.yaml', draft.replace('量化耗时', '量化长尾耗时'));
  const updated = cli(revise);
  assert.deepEqual(stored().artifacts, updated.artifacts);
  assert.equal(stored().evidence[0].id, 'client');
  assert.equal(cli(revise, 1).errors[0].code, 'CONFLICT');
  assert.equal(show().acceptance.checks[0].status, 'stale');
  cli(check);
  cli(publish);
  assert.equal(show().state, 'archived');
  assert.deepEqual(show().artifacts, updated.artifacts);
  assert.equal(cli(revise, 1).errors[0].code, 'READ_ONLY');
});

test('Auto 验证依赖、实例路径和校验器，拒绝的修订保留原快照', t => {
  const { cli, write } = fixture(t);
  cli(['change', 'create', 'units', '--goal', '拆分服务', '--schema', 'auto']);
  const apply = ['change', 'schema', 'units', '--file', 'draft.yaml'];
  const base = 'artifacts:\n  api: {type: api, reason: 固化接口, consumer: 客户端}\n';
  write('draft.yaml', base + [
    '  read: {type: service-spec, unit: read, requires: [api], reason: 读, consumer: 后端}',
    '  write: {type: service-spec, unit: write, requires: [api], reason: 写, consumer: 后端}',
    '  bench: {output: bench.md, skill: team-perf, requires: [read, write], reason: 压测, consumer: 后端}',
  ].join('\n'));
  const saved = cli(apply);
  assert.equal(saved.artifacts.read.unit, 'read');
  assert.equal(saved.artifacts.read.output, 'units/read/spec.md');
  assert.deepEqual(saved.artifacts.bench.deps, ['units/read/spec.md', 'units/write/spec.md']);
  write('draft.yaml', stringify({ artifacts: saved.artifacts }));
  assert.equal(cli([...apply, '--revision', saved.schemaRevision]).schemaRevision, saved.schemaRevision);
  for (const patch of [{ validate: { tool: 'check-module-format' } }, { output: 'elsewhere.md' }, { requires: ['api'] }]) {
    write('draft.yaml', stringify({ artifacts: { ...saved.artifacts, read: { ...saved.artifacts.read, ...patch } } }));
    assert.equal(cli([...apply, '--revision', saved.schemaRevision], 1).errors[0].code, 'SCHEMA');
  }
  for (const invalid of ['type: missing', 'type: service-spec', 'output: ../file', 'output: evidence',
    'output: api.md/child', 'output: api.md', 'output: x, requires: [bad]', 'output: x, after: [more]',
    'output: x, validate: {tool: unknown}']) {
    write('draft.yaml', base + '  more: {reason: 复核, consumer: 开发, ' + invalid + '}');
    cli([...apply, '--revision', saved.schemaRevision], 1);
  }
  const result = cli(['change', 'show', 'units']);
  assert.equal(result.schemaRevision, saved.schemaRevision);
  assert.deepEqual(result.dependencies.batches, [['api.md'], ['units/read/spec.md', 'units/write/spec.md'], ['bench.md']]);
  assert.ok(existsSync(result.dependencies.items[0].templatePath));
  assert.equal(result.dependencies.items[1].validate.tool, 'check-service-format');
  assert.equal(result.dependencies.items.at(-1).skill, 'team-perf');
});

test('Auto 对语义要求逐条留据，工作树变化后重判路径规则', t => {
  const { root, cli, write, commit } = fixture(t);
  const file = 'truss/config.yaml';
  write(file, readFileSync(join(root, file), 'utf8') + [
    '', 'schema: auto', 'auto:', '  required: [plan]', '  rules:',
    '    - {when: 修改接口, require: [api]}', '    - {paths: [refund.json], require: [testcase]}',
  ].join('\n'));
  commit();
  cli(['change', 'create', 'refund', '--goal', '退款']);
  const apply = ['change', 'schema', 'refund', '--file', 'draft.yaml'];
  const plan = 'artifacts:\n  steps: {type: plan, reason: 协作, consumer: 开发}\n';
  write('draft.yaml', plan);
  assert.equal(cli(apply, 1).errors[0].code, 'SCHEMA_DECISION');
  const decision = 'decisions: {修改接口: {applies: true, reason: 新字段}}\n';
  write('draft.yaml', decision + plan);
  assert.equal(cli(apply, 1).errors[0].message, 'api');
  const valid = decision + plan + '  contract: {type: api, reason: 新字段, consumer: 前端}\n';
  write('draft.yaml', valid);
  write('notes.md', '独立修改不触发退款数据的路径规则');
  const saved = cli(apply);
  assert.deepEqual(saved.decisions, { 修改接口: { applies: true, reason: '新字段' } });
  assert.deepEqual(cli(['change', 'show', 'refund']).decisions, saved.decisions);
  write('refund.json', '{"cents":100}');
  assert.equal(cli(['change', 'show', 'refund']).nextAction, 'define-schema');
  for (const args of [['check', '--change', 'refund'], ['change', 'publish', 'refund']]) {
    assert.equal(cli(args, 1).errors[0].message, 'testcase');
  }
  write('draft.yaml', valid + '  tests: {type: testcase, reason: 验证, consumer: 测试}');
  const latest = cli([...apply, '--revision', saved.schemaRevision]);
  assert.equal(cli(['change', 'show', 'refund']).nextAction, 'complete-artifacts');
  write('draft.yaml', stringify({ artifacts: latest.artifacts, decisions: { 修改接口: { applies: false, reason: '核实无需调整' } } }));
  const revised = cli([...apply, '--revision', latest.schemaRevision]);
  assert.notEqual(revised.schemaRevision, latest.schemaRevision);
  write(file, 'schema: auto\n');
  write('draft.yaml', stringify({ artifacts: revised.artifacts }));
  cli([...apply, '--revision', revised.schemaRevision]);
  const current = cli(['change', 'show', 'refund']);
  assert.equal(current.decisions, undefined);
  assert.doesNotMatch(readFileSync(current.file, 'utf8'), /^decisions:/m);
});

test('命名模板回查当前候选，保留已选绑定并拒绝移除传递前置和篡改依赖', t => {
  const { cli, write, root } = fixture(t);
  const template = 'truss/schemas/mobile.yaml';
  write(template, ['artifacts:', '  spec: {output: spec.md}', '  api: {output: api.md, requires: [spec]}',
    '  plan: {output: plan.md, requires: [api], required: true}'].join('\n'));
  cli(['change', 'create', 'mobile', '--goal', '移动端', '--schema', 'mobile']);
  const original = readFileSync(join(root, template), 'utf8');
  write(template, original.replace('spec.md', 'detail.md') + '\n  report: {output: report.md, when: 需要评审, after: [api]}');
  const show = ['change', 'show', 'mobile'];
  assert.deepEqual(cli(show).dependencies.batches, [['spec.md'], ['api.md'], ['plan.md']]);
  assert.equal(cli(show).candidates.report.when, '需要评审');
  const scope = ['change', 'scope', 'mobile'];
  cli([...scope, '--include', 'report']);
  assert.deepEqual(cli(show).artifacts.report, { output: 'report.md', deps: ['api.md'] });
  assert.equal(cli([...scope, '--remove-dep', 'report.md:api.md'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  cli([...scope, '--exclude', 'report']);
  assert.equal(cli(show).artifacts.spec.output, 'spec.md');
  const file = 'truss/changes/mobile/change.md';
  const before = readFileSync(join(root, file), 'utf8');
  assert.equal(cli(['change', 'scope', 'mobile', '--exclude', 'spec'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  write(template, 'artifacts: {}');
  assert.deepEqual(cli(show).dependencies.batches, [['spec.md'], ['api.md'], ['plan.md']]);
  assert.equal(cli([...scope, '--exclude', 'spec'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  write(template, 'artifacts: {conflict: {output: spec.md}}');
  assert.equal(cli([...scope, '--include', 'conflict'], 1).errors[0].code, 'SCHEMA');
  assert.equal(readFileSync(join(root, file), 'utf8'), before);
  rmSync(join(root, template));
  for (const args of [show, [...scope, '--include', 'api']]) {
    const error = cli(args, 1).errors[0];
    assert.equal(error.code, 'SCHEMA');
    assert.match(error.fix, /truss\/schemas\/mobile.yaml/);
  }
  assert.equal(readFileSync(join(root, file), 'utf8'), before);
  write(template, original);
  const { artifacts } = cli(show);
  artifacts.api.deps = [];
  write(file, '---\n' + stringify({ schema: 'mobile', artifacts }) + '---\n');
  assert.equal(cli(show, 1).errors[0].code, 'ARTIFACT_REQUIRED');
  assert.equal(cli(['check', '--change', 'mobile'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
  assert.equal(cli(['change', 'publish', 'mobile'], 1).errors[0].code, 'ARTIFACT_REQUIRED');
});

test('必需产物可省略技能或建议外部技能，模板、指令和校验独立生效', t => {
  const { cli, write, root } = fixture(t);
  write('templates/notes.md', '# 分析');
  write('truss/schemas/optional.yaml', [
    'artifacts:',
    '  notes: {output: notes.md, required: true, template: templates/notes.md, instruction: 写出复现步骤}',
    '  data: {output: data.md, required: true, skill: company-database-design}',
    '  plan: {output: plan.md, required: true, validate: {tool: check-plan}}',
    '  service: {output: service.md, skill: truss-api-data, template: templates/api-ipc.md}',
  ].join('\n'));
  cli(['change', 'create', 'optional', '--goal', '调整数据', '--schema', 'optional', '--include', 'service']);
  const show = () => cli(['change', 'show', 'optional']);
  const items = show().dependencies.items;
  const notes = items.find(item => item.id === 'notes');
  assert.equal(notes.skill, undefined);
  assert.equal(notes.instruction, '写出复现步骤');
  assert.equal(notes.templatePath, join(root, 'templates/notes.md'));
  assert.equal(items.find(item => item.id === 'data').skill, 'company-database-design');
  assert.ok(existsSync(items.find(item => item.id === 'service').templatePath));
  for (const file of ['notes', 'data', 'service']) write('truss/changes/optional/' + file + '.md', '# 内容');
  write('refund.json', '{"cents":100}');
  const check = ['check', '--change', 'optional', '--run'];
  assert.equal(cli(check, 1).errors[0].code, 'ARTIFACT');
  write('truss/changes/optional/plan.md', '# 计划');
  assert.equal(cli(check, 1).errors[0].tool, 'check-plan');
  write('truss/changes/optional/plan.md', '- [x] 1. 已核实');
  assert.equal(show().dependencies.items.find(item => item.id === 'plan').validation.ok, true);
  cli(check);
  cli(['change', 'publish', 'optional']);
});

test('未入选的校验不阻塞，提案校验失败时阻止验收和发布', t => {
  const { cli, write } = fixture(t);
  write('truss/schemas/proposal.yaml', 'artifacts:\n  prd: {output: requirements.md, validate: {tool: check-proposal}}');
  cli(['change', 'create', 'draft', '--goal', '需求', '--schema', 'proposal']);
  write('refund.json', '{"cents":100}');
  cli(['check', '--change', 'draft', '--run']);
  cli(['change', 'scope', 'draft', '--include', 'prd']);
  write('truss/changes/draft/requirements.md', '# 草稿\n<!-- 待补充 -->');
  const status = cli(['change', 'show', 'draft']);
  assert.equal(status.nextAction, 'repair-artifacts');
  assert.equal(status.dependencies.items[0].validation.ok, false);
  for (const args of [['check', '--change', 'draft'], ['change', 'publish', 'draft']]) {
    const error = cli(args, 1).errors[0];
    assert.equal(error.tool, 'check-proposal');
    assert.equal(error.artifact, 'requirements.md');
  }
});

test('条件模板校验所有备选路径、绑定和依赖，失败不占用名称', t => {
  const { cli, write, root } = fixture(t);
  for (const definition of ['output: api.md, skill: " "', 'output: api.md, requires: [missing]',
    'output: api.md, validate: {tool: check-plan}', 'output: api.md, validate: {tool: unknown}', 'output: api.md, template: ../outside',
    'output: ../api.md', 'output: plan.md', 'output: api.md, after: [api]', 'output: api.md, required: yes']) {
    write('truss/schemas/check.yaml', 'artifacts:\n  plan: {output: plan.md}\n  api: {' + definition + '}\n');
    cli(['change', 'create', 'invalid', '--schema', 'check', '--goal', '验证'], 1);
    assert.equal(existsSync(join(root, 'truss/changes/invalid')), false);
  }
});

test('无效 Schema 在创建前拒绝，同一变更名可以修正后重试', t => {
  const { root, cli, write } = fixture(t);
  const create = ['change', 'create', 'retry', '--goal', '重试', '--schema'];
  write('truss/schemas/bad.yaml', 'a: [b]\nb: [a]');
  write('truss/schemas/out.yaml', 'plan.md: [../outside]');
  for (const [schema, code] of [['absent', 'SCHEMA'], ['../bad', 'SCHEMA'], ['bad', 'ARTIFACT_CYCLE'], ['out', 'PATH']]) {
    assert.equal(cli([...create, schema], 1).errors[0].code, code);
    assert.equal(existsSync(join(root, 'truss/changes/retry')), false);
  }
  write('truss/schemas/bad.yaml', 'a: []');
  assert.equal(cli([...create, 'bad']).schema, 'bad');
});

test('视频混剪示例可从当前规范追溯到引入重命名的归档变更', () => {
  const root = join(import.meta.dirname, '../examples/video-mixer');
  const bin = join(import.meta.dirname, '../bin/truss.mjs');
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [bin, ...args], { cwd: root, encoding: 'utf8' }));
  const { archived } = cli('change', 'list');
  assert.deepEqual(archived.map(item => item.name), ['local-video-mixer-mvp', 'project-rename-copy']);
  for (const item of archived) {
    assert.ok(item.managed && item.goal);
    const change = cli('change', 'show', item.name);
    assert.ok(change.archived);
    assert.equal(change.goal, item.goal);
    const docs = cli('context', '--change', item.name);
    assert.ok(docs.results.some(hit => hit.path === item.dir + '/data-model.md'));
  }
  const current = cli('context', '重命名工程', '--source', 'spec');
  const service = current.results.find(hit => hit.path.endsWith('/mixer-service-project/mixer-service-project.md'));
  const history = cli('context', '重命名工程', '--change', 'project-rename-copy');
  assert.ok(history.results.some(hit => hit.path.endsWith('/mixer-service-project/spec.md') && hit.source === 'change'));
  assert.ok(service.references.includes(archived[1].dir + '/proposal.md'));
  const plan = cli('tool', 'plan', 'check-plan', archived[1].dir);
  assert.equal(plan.done, plan.total);
  assert.ok(plan.coverage.total > 0);
  assert.deepEqual(plan.coverage.unmapped, []);
  assert.deepEqual(plan.sceneCoverage.map(scene => scene.unmapped), [[]]);
  const specs = cli('tool', 'main', 'check-specs');
  assert.equal(specs.stats.units, 4);
  const baseline = cli('tool', 'architecture', 'check-baseline');
  assert.equal(baseline.completed.length, specs.stats.units);
});

test('整份规则发布后生效并归档，重跑幂等', t => {
  const { root, cli, write } = fixture(t);
  cli(['change', 'create', 'refund', '--goal', '确认退款规则']);
  const staged = cli(['change', 'stage', 'refund', '--rule', 'refund.md']);
  assert.equal(staged.current, 'absent');
  write('truss/changes/refund/rules/refund.md', '# 退款规则\n\n可退额为实付减去已退。\n');
  cli(['check', '--change', 'refund', '--run']);
  const published = cli(['change', 'publish', 'refund']);
  assert.equal(readFileSync(join(root, 'truss/specs/refund.md'), 'utf8'), '# 退款规则\n\n可退额为实付减去已退。\n');
  assert.equal(published.archivedAs.endsWith('-refund'), true);
  assert.ok(existsSync(join(root, 'truss/changes/archive', published.archivedAs, 'change.md')));
  assert.equal(cli(['context', '--source', 'spec']).total, 1);
  const again = cli(['change', 'publish', 'refund']);
  assert.deepEqual(again.rules, ['truss/specs/refund.md']);
  assert.deepEqual(cli(['change', 'list']).active, []);
});

test('计划未完成时拒绝发布', t => {
  const { cli, write } = fixture(t);
  cli(['change', 'create', 'plan', '--goal', '按计划实施']);
  write('refund.json', '{"cents": 100, "note": "plan"}');
  write('truss/changes/plan/plan.md', '- [ ] 1. 实现退款\n');
  cli(['check', '--change', 'plan', '--run']);
  const blocked = cli(['change', 'publish', 'plan'], 1);
  assert.equal(blocked.errors[0].code, 'INCOMPLETE');
  write('truss/changes/plan/plan.md', '- [x] 1. 实现退款\n');
  cli(['check', '--change', 'plan', '--run']);
  cli(['change', 'publish', 'plan']);
});

test('接续先补前置产物，修订追踪文件引用、组内和跨组下游，验收过期后重新检查', t => {
  const { cli, write } = fixture(t);
  cli(['change', 'create', 'flow', '--goal', '退款']);
  const show = (...args) => cli(['change', 'show', 'flow', ...args]);
  const dir = 'truss/changes/flow/';
  assert.equal(show().state, 'planning');
  cli(['change', 'scope', 'flow', '--add-dep', 'plan.md:api.md', '--add-dep', 'plan.md:design.md',
    '--add-dep', 'api.md:proposal.md', '--add-dep', 'design.md:proposal.md']);
  assert.deepEqual(show().dependencies.batches, [['proposal.md'], ['api.md', 'design.md'], ['plan.md']]);
  assert.equal(cli(['change', 'publish', 'flow'], 1).errors[0].code, 'ARTIFACT');
  write(dir + 'api.md', '# Refund');
  write(dir + 'design.md', '# 页面');
  write(dir + 'proposal.md', '# 退款需求');
  const plan = ['## 1. 接口', '- [ ] 1.1 实现退款', '  引用：api.md :: "Refund"',
    '- [ ] 1.2 验证', '  依赖：1.1', '', '## 2. 集成 [依赖: 1]', '- [ ] 2.1 联调'].join('\n');
  write(dir + 'plan.md', plan);
  const state = show('--path', 'proposal.md');
  assert.equal(state.state, 'implementing');
  assert.deepEqual(state.impact.tasks, ['1.1', '1.2', '2.1']);
  assert.deepEqual(state.plan.ready, ['1.1']);
  assert.equal(state.plan.tasks[0].title, '实现退款');
  assert.equal(state.plan.tasks[0].line, 2);
  assert.equal(cli(['change', 'list']).active[0].progress.remaining, 3);
  write(dir + 'plan.md', plan.replaceAll('[ ]', '[x]'));
  write('refund.json', '{"cents":100}');
  assert.equal(show().state, 'verifying');
  cli(['check', '--change', 'flow', '--run']);
  assert.equal(show().state, 'publishable');
  write(dir + 'proposal.md', '# 部分退款');
  assert.equal(show().acceptance.checks[0].status, 'stale');
  write(dir + 'change.md', '---\nartifacts: {a: {output: a, deps: [b]}, b: {output: b, deps: [a]}}\n---');
  assert.equal(cli(['change', 'show', 'flow'], 1).errors[0].code, 'ARTIFACT_CYCLE');
  write(dir + 'change.md', '---\nartifacts: {a: {output: a, deps: [../b]}}\n---');
  assert.equal(cli(['change', 'show', 'flow'], 1).errors[0].code, 'PATH');
});

test('后续单元链接失效时预检阻止目录移动、规则写入和前面单元落盘', t => {
  const { root, cli, write } = fixture(t);
  cli(['change', 'create', 'batch', '--goal', '多个单元']);
  cli(['change', 'stage', 'batch', '--rule', 'rule.md']);
  write('truss/changes/batch/rules/rule.md', '# 业务规则');
  write('truss/specs/index.md', ['| 单元 ID | 类型 | 主规范 |','|---|---|---|',
    '| a | module | [a](a.md) |', '| b | module | [b](b.md) |'].join('\n'));
  for (const id of ['a', 'b']) {
    write('truss/changes/batch/units/' + id + '/spec.md', '# 单元 (' + id + ')\n' + (id === 'b' ? '[引用](missing.md)' : ''));
    cli(['change', 'stage', 'batch', '--unit', id, '--to', id + '.md']);
  }
  cli(['check', '--change', 'batch', '--run']);
  const error = cli(['change', 'publish', 'batch'], 1);
  assert.ok(error.errors.some(item => item.code === 'BROKEN_LINK'));
  assert.ok(existsSync(join(root, 'truss/changes/batch/change.md')));
  for (const file of ['a.md', 'b.md', 'rule.md']) assert.equal(existsSync(join(root, 'truss/specs', file)), false);
});

test('新单元发布写入主规范并回读索引，重跑返回 skipped', t => {
  const { root, cli, write } = fixture(t);
  cli(['change', 'create', 'unit', '--goal', '新增退款单元']);
  write('truss/specs/index.md', [
    '# 单元索引',
    '',
    '| 单元 ID | 类型 | 主规范 | 状态 | 原型 |',
    '|---|---|---|---|---|',
    '| refund-module-amount | module | [金额](refund/amount.md) | active | — |',
    '',
  ].join('\n'));
  write('truss/changes/unit/units/refund-module-amount/spec.md', '# 退款金额 (refund-module-amount)\n\n## 1. 规则\n\n| ID | 值 |\n|---|---|\n| A | 原 |');
  write('truss/changes/unit/design.md', '# 设计\n\n目标 [金额规范](../../../truss/specs/refund/amount.md)。\n');
  cli(['change', 'stage', 'unit', '--unit', 'refund-module-amount', '--to', 'refund/amount.md']);
  cli(['check', '--change', 'unit', '--run']);
  const published = cli(['change', 'publish', 'unit']);
  assert.equal(published.units[0].dest, 'truss/specs/refund/amount.md');
  assert.equal(readFileSync(join(root, 'truss/specs/refund/amount.md'), 'utf8').includes('退款金额'), true);
  assert.equal(cli(['check', '--change', 'unit']).ok, true);
  const again = cli(['change', 'publish', 'unit']);
  assert.equal(again.units[0].skipped, true);
  assert.deepEqual(cli(['change', 'list']).archived.map(item => item.name), ['unit']);
});

test('增量单元合并进已有主规范', t => {
  const { root, cli, write, commit } = fixture(t);
  write('truss/specs/refund/amount.md', '# 退款金额 (refund-module-amount)\n\n## 1. 规则\n\n| ID | 值 |\n|---|---|\n| A | 原 |\n| B | 保留 |\n');
  write('truss/specs/index.md', [
    '# 单元索引',
    '',
    '| 单元 ID | 类型 | 主规范 | 状态 | 原型 |',
    '|---|---|---|---|---|',
    '| refund-module-amount | module | [金额](refund/amount.md) | active | — |',
    '',
  ].join('\n'));
  commit();
  cli(['change', 'create', 'delta', '--goal', '调整退款金额']);
  write('refund.json', '{"cents": 100, "note": "delta"}');
  write('truss/changes/delta/units/refund-module-amount/spec.md', '# 退款金额 (refund-module-amount)（增量）\n\n## 1. 规则\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 修改 | A | 当前 |\n');
  cli(['check', '--change', 'delta', '--run']);
  cli(['change', 'publish', 'delta']);
  const merged = readFileSync(join(root, 'truss/specs/refund/amount.md'), 'utf8');
  assert.match(merged, /当前/);
  assert.match(merged, /保留/);
});

test('同一规则目标被其他变更先发布时按 CONFLICT 处理', t => {
  const { root, cli, write } = fixture(t);
  for (const name of ['first', 'second']) {
    cli(['change', 'create', name, '--goal', '发布退款规则']);
    cli(['change', 'stage', name, '--rule', 'refund.md']);
  }
  write('truss/changes/first/rules/refund.md', '# 退款规则\n\n第一版。\n');
  write('truss/changes/second/rules/refund.md', '# 退款规则\n\n第二版。\n');
  cli(['check', '--change', 'first', '--run']);
  cli(['check', '--change', 'second', '--run']);
  cli(['change', 'publish', 'first']);
  const conflict = cli(['check', '--change', 'second'], 1);
  assert.equal(conflict.errors[0].code, 'CONFLICT');
  const current = cli(['change', 'stage', 'second', '--rule', 'refund.md']).current;
  write('truss/changes/second/rules/refund.md', '# 退款规则\n\n第一版。\n\n第二版。\n');
  cli(['change', 'stage', 'second', '--rule', 'refund.md', '--refresh', current]);
  cli(['check', '--change', 'second', '--run']);
  cli(['change', 'publish', 'second']);
  assert.match(readFileSync(join(root, 'truss/specs/refund.md'), 'utf8'), /第一版[\s\S]*第二版/);
});

test('归档重写变更内链接后证据仍然有效', t => {
  const { root, cli, write } = fixture(t);
  write('src/refund.js', 'export const refund = 1;\n');
  cli(['change', 'create', 'links', '--goal', '归档后复用证据']);
  write('truss/changes/links/design.md', '# 设计\n\n依据 [退款实现](../../../src/refund.js)。\n');
  write('truss/changes/links/notes.md', '# 备注\n\n```text\n[代码示例](../../../src/refund.js)\n```\n\n[失效链接](../../../src/missing.js)\n');
  cli(['change', 'stage', 'links', '--rule', 'refund.md']);
  write('truss/changes/links/rules/refund.md', '# 退款规则\n\n可退额不超过实付。\n');
  write('refund.json', '{"cents": 100, "note": "links"}');
  cli(['check', '--change', 'links', '--run']);
  const published = cli(['change', 'publish', 'links']);
  const archived = join(root, 'truss/changes/archive', published.archivedAs, 'design.md');
  assert.match(readFileSync(archived, 'utf8'), /\.\.\/\.\.\/\.\.\/\.\.\/src\/refund\.js/);
  assert.equal(published.rewrittenLinks, 1);
  const after = cli(['check', '--change', 'links']);
  assert.deepEqual(after.completed, ['client']);
  assert.equal(after.ok, true);
});

test('check --change 输出 affectedKnowledge 与 staleKnowledge，过滤非活跃知识且不阻断验收或改变证据版本', t => {
  const { root, cli, write, commit } = fixture(t);
  write('package.json', JSON.stringify({ dependencies: { sdk: '^1.0.0' } }));
  write('src/orders/refund.ts', 'export const refund = 1;\n');
  write('test/refund.test.js', '// v1\n');
  write('test/other.test.js', '// other\n');
  write('truss/knowledge/paths-hit.md', [
    '---', 'title: 路径命中经验', 'paths: [src/orders/**]', 'evidence: [test/refund.test.js]', '---', '', '# 正文标题', '说明',
  ].join('\n'));
  write('truss/knowledge/evidence-hit.md', [
    '---', 'title: 证据命中经验', 'status: effective', 'paths: [docs/unrelated/**]', 'evidence: [test/refund.test.js]', '---', '', '# 证据命中',
  ].join('\n'));
  write('truss/knowledge/stale-missing.md', [
    '---', 'title: 证据缺失经验', 'paths: [src/orders/**]', 'evidence: [test/missing.test.js]', '---', '', '# 缺失证据',
  ].join('\n'));
  write('truss/knowledge/stale-dep.md', [
    '---', 'dependencies: {sdk: "^1.0.0"}', 'evidence: [test/other.test.js]', '---', '', '# 依赖漂移正文', '依赖说明',
  ].join('\n'));
  write('truss/knowledge/unrelated.md', [
    '---', 'title: 无关经验', 'paths: [lib/other/**]', 'evidence: [test/other.test.js]', '---', '', '# 无关经验',
  ].join('\n'));
  write('truss/knowledge/superseded.md', [
    '---', 'title: 已替代经验', 'status: superseded', 'paths: [src/orders/**]', 'evidence: [test/gone.test.js]', '---', '', '# 已替代',
  ].join('\n'));
  write('truss/knowledge/deprecated.md', [
    '---', 'title: 已废弃经验', 'status: deprecated', 'paths: [src/orders/**]', 'evidence: [test/gone2.test.js]', '---', '', '# 已废弃',
  ].join('\n'));
  commit();
  cli(['change', 'create', 'link', '--goal', '知识联动验收']);
  write('src/orders/refund.ts', 'export const refund = 2;\n');
  write('test/refund.test.js', '// v2\n');
  write('package.json', JSON.stringify({ dependencies: { sdk: '^2.0.0' } }));
  write('refund.json', '{"cents": 100, "note": "link"}');
  write('docs/guide.md', '# 指南\n');

  const plainRun = cli(['check', '--run']);
  assert.equal(plainRun.ok, true);
  assert.equal('staleKnowledge' in plainRun, false);
  assert.equal('affectedKnowledge' in plainRun, false);
  const plainRead = cli(['check']);
  assert.equal(plainRead.ok, true);
  assert.equal('staleKnowledge' in plainRead, false);
  assert.equal('affectedKnowledge' in plainRead, false);

  const result = cli(['check', '--change', 'link', '--run']);
  assert.equal(result.ok, true);
  assert.equal('settlement' in result, false);
  assert.deepEqual(result.affectedKnowledge, [
    { path: 'truss/knowledge/evidence-hit.md', title: '证据命中经验', matchedFiles: ['test/refund.test.js'] },
    { path: 'truss/knowledge/paths-hit.md', title: '路径命中经验', matchedFiles: ['src/orders/refund.ts', 'test/refund.test.js'] },
    { path: 'truss/knowledge/stale-missing.md', title: '证据缺失经验', matchedFiles: ['src/orders/refund.ts'] },
  ]);
  assert.deepEqual(result.staleKnowledge, [
    { path: 'truss/knowledge/stale-dep.md', title: '依赖漂移正文',
      reviewReasons: [{ type: 'dependency', name: 'sdk', expected: '^1.0.0', actual: '^2.0.0' }] },
    { path: 'truss/knowledge/stale-missing.md', title: '证据缺失经验',
      reviewReasons: [{ type: 'missing-evidence', path: 'test/missing.test.js' }] },
  ]);

  const notePath = 'truss/knowledge/paths-hit.md';
  write(notePath, readFileSync(join(root, notePath), 'utf8') + '\n补充背景，不改变验收版本。\n');
  const afterEdit = cli(['check', '--change', 'link']);
  assert.equal(afterEdit.ok, true);
  assert.equal(afterEdit.version, result.version);
  assert.equal(afterEdit.reviewVersion, result.reviewVersion);
  assert.deepEqual(afterEdit.completed, result.completed);
  const show = cli(['change', 'show', 'link']);
  assert.equal(show.state, 'publishable');
  assert.equal('staleKnowledge' in show.acceptance, false);
});

test('同路径两次独立修复才提示，验收与归档重读不增加次数', t => {
  const { cli, write, commit } = fixture(t);
  cli(['init', '--host', 'codex', '--skills', 'mistake-to-guard,testing']);
  commit();
  const start = (name, cents) => {
    cli(['change', 'create', name, '--goal', '退款', '--schema', 'bugfix']);
    write('truss/changes/' + name + '/testcase.md', '核对退款金额');
    write('refund.json', JSON.stringify({ cents: 100, note: cents }));
    return cli(['check', '--change', name, '--run']);
  };
  assert.deepEqual(start('first', 1).nextSteps, []);
  assert.deepEqual(cli(['change', 'publish', 'first']).nextSteps, []);
  assert.deepEqual(cli(['change', 'show', 'first']).bugfixPaths, ['refund.json']);
  commit();
  const second = start('second', 2);
  assert.equal(second.ok, true);
  assert.equal(second.nextSteps.length, 1);
  const [step] = second.nextSteps;
  assert.equal(step.action, 'repeated-bugfix');
  assert.equal(step.blocking, false);
  assert.deepEqual(step.skills, ['mistake-to-guard', 'truss-testing']);
  assert.deepEqual(step.matches, [{ path: 'refund.json', changes: ['first', 'second'] }]);
  assert.match(step.fix, /truss\/config.yaml/);
  assert.equal(cli(['change', 'show', 'second']).state, 'publishable');
  for (let i = 0; i < 2; i++) assert.deepEqual(cli(['change', 'publish', 'second']).nextSteps, second.nextSteps);
});

test('仅统计当前命中的归档路径和单元，计划去重且只建议实际安装的技能', t => {
  const { cli, write } = fixture(t);
  const archive = 'truss/changes/archive/';
  for (const [id, schema, path, unit] of [
    ['a', 'bugfix', 'refund.json', 'pay'], ['b', 'bugfix', 'order.json', 'pay'], ['c', 'feature', 'refund.json', 'pay'],
  ]) {
    write(archive + id + '/change.md', '---\n' + stringify({ schema, units: { [unit]: 'pay.md' } }) + '---\n');
    write(archive + id + '/plan.md', '- [x] 1. 修复\n  文件：' + path + ', ' + path + '\n');
  }
  cli(['change', 'create', 'current', '--goal', '退款']);
  write('refund.json', '{"cents":100}');
  const run = () => cli(['check', '--change', 'current', '--run']);
  assert.deepEqual(run().nextSteps, []);
  cli(['init', '--host', 'pi', '--skills', 'testing']);
  assert.deepEqual(run().nextSteps, []);
  const current = 'truss/changes/current/change.md';
  write(current, '---\ngoal: 退款\nunits: {pay: pay.md}\n---\n');
  const signal = run().nextSteps[0];
  assert.deepEqual(signal.matches, [{ unit: 'pay', changes: ['a', 'b'] }]);
  assert.deepEqual(signal.skills, ['truss-testing']);
  assert.doesNotMatch(signal.fix, /mistake-to-guard/);
  write(archive + 'd/change.md', '---\nschema: bugfix\nbugfixPaths: [refund.json]\n---\n');
  write(archive + 'broken/change.md', '---\nbroken: [\n---\n');
  const result = run();
  assert.ok(result.nextSteps[0].matches.some(item => item.path === 'refund.json'));
  assert.equal(result.suggestionErrors[0].source, archive + 'broken');
});

test('同一技能合并阶段与两种复盘依据，查询、验收与发布复用同一组证据', t => {
  const { cli, write, commit } = fixture(t);
  cli(['init', '--host', 'codex', '--skills', 'mistake-to-guard,testing']);
  write('truss/changes/archive/previous/change.md', '---\nschema: bugfix\nbugfixPaths: [refund.json]\n---\n');
  commit();
  cli(['change', 'create', 'refund', '--goal', '金额', '--schema', 'bugfix']);
  write('truss/changes/refund/testcase.md', '金额');
  const host = ['--host', 'codex'];
  const check = ['check', '--change', 'refund'];
  write('refund.json', '{"cents":0}');
  const failed = cli([...check, '--run', ...host], 1);
  assert.equal(failed.phase, 'verifying');
  assert.ok(!failed.suggestedSkills[0].reasons.includes('rework'));
  write('refund.json', '{"cents":100}');
  const passed = cli([...check, '--run', ...host]);
  assert.equal(passed.phase, 'publishable');
  assert.deepEqual(passed.suggestedSkills.map(({ skill, reasons }) => [skill, reasons]), [
    ['mistake-to-guard', ['stage', 'repeated-bugfix', 'rework']], ['truss-testing', ['repeated-bugfix']],
  ]);
  assert.deepEqual(passed.nextSteps.map(step => step.action), ['repeated-bugfix', 'rework']);
  assert.deepEqual(passed.nextSteps[0].matches, [{ path: 'refund.json', changes: ['previous', 'refund'] }]);
  assert.deepEqual(passed.nextSteps[1].checks, [{ id: 'client', from: failed.version, to: passed.version }]);
  const other = cli([...check, '--host', 'claude']);
  assert.deepEqual([other.version, other.nextSteps, other.suggestedSkills], [passed.version, [], []]);
  for (const args of [['change', 'show', 'refund'], check, ['change', 'publish', 'refund']]) {
    const result = cli([...args, ...host]);
    assert.ok(!('gate' in result));
    assert.deepEqual(result.suggestedSkills, passed.suggestedSkills);
    assert.deepEqual(result.acceptance?.nextSteps ?? result.nextSteps, passed.nextSteps);
  }
  const archived = cli(['change', 'show', 'refund', ...host]);
  assert.deepEqual([archived.phase, archived.suggestedSkills], [null, []]);
});

test('同一检查在失败后修订通过才提示返工，复用与发布保留证据', t => {
  const { cli, write, commit } = fixture(t);
  cli(['init', '--host', 'claude', '--skills', 'mistake-to-guard']);
  commit();
  cli(['change', 'create', 'fix', '--goal', '退款', '--schema', 'default']);
  write('truss/changes/fix/plan.md', '- [x] 1. 核实金额\n');
  const args = ['check', '--change', 'fix'];
  write('refund.json', '{"cents":0}');
  const failed = cli([...args, '--run'], 1);
  assert.ok(!failed.nextSteps.some(step => step.action === 'rework'));
  write('refund.json', '{"cents":100}');
  const passed = cli([...args, '--run']);
  const [step] = passed.nextSteps;
  assert.equal(step.action, 'rework');
  assert.equal(step.blocking, false);
  assert.deepEqual(step.skills, ['mistake-to-guard']);
  assert.deepEqual(step.checks, [{ id: 'client', from: failed.version, to: passed.version }]);
  assert.deepEqual(cli(args).nextSteps, passed.nextSteps);
  assert.deepEqual(cli([...args, '--run']).nextSteps, passed.nextSteps);
  for (const note of ['C', 'D']) {
    write('refund.json', JSON.stringify({ cents: 100, note }));
    const normal = cli([...args, '--run']);
    assert.notEqual(normal.version, passed.version);
    assert.deepEqual(normal.nextSteps, passed.nextSteps);
  }
  assert.deepEqual(cli([...args, '--run', '--force']).nextSteps, passed.nextSteps);
  write('refund.json', '{"cents":-1}');
  const secondFailure = cli([...args, '--run'], 1);
  write('refund.json', '{"cents":100,"note":"修复"}');
  const secondFix = cli([...args, '--run']);
  const event = { from: secondFailure.version, to: secondFix.version };
  assert.deepEqual(secondFix.nextSteps[0].checks, [{ id: 'client', ...event }]);
  assert.deepEqual(cli(['change', 'show', 'fix']).evidence[0].rework, event);
  assert.equal(cli(['change', 'show', 'fix']).state, 'publishable');
  assert.deepEqual(cli(['change', 'publish', 'fix']).nextSteps, secondFix.nextSteps);
});

test('同版重试与正常修订不算返工', t => {
  const { cli, write, commit } = fixture(t);
  cli(['init', '--host', 'codex', '--skills', 'mistake-to-guard']);
  write('.gitignore', 'ready\n');
  write('truss/config.yaml', stringify({
    checks: { client: { command: ['node', '-e', "process.exit(Number(!require('fs').existsSync('ready')))"] } },
    rules: { refunds: { paths: ['refund.json'], checks: ['client'] } },
  }));
  commit();
  cli(['change', 'create', 'retry', '--goal', '退款']);
  write('refund.json', '{"cents":100}');
  const args = ['check', '--change', 'retry', '--run'];
  const failed = cli(args, 1);
  write('ready', 'yes');
  const passed = cli(args);
  assert.equal(passed.version, failed.version);
  assert.deepEqual(passed.nextSteps, []);
  write('refund.json', '{"cents": 100, "verified":true}');
  assert.deepEqual(cli(args).nextSteps, []);
  assert.deepEqual(cli([...args, '--force']).nextSteps, []);
});

test('更换检查命令或未安装纠错专项时不报返工', t => {
  const { cli, write, commit } = fixture(t);
  cli(['init', '--host', 'pi', '--skills', 'testing']);
  commit();
  cli(['change', 'create', 'refund', '--schema', 'bugfix', '--goal', '金额']);
  write('truss/changes/refund/testcase.md', '金额正确');
  const run = ['check', '--change', 'refund', '--run'];
  write('refund.json', '{"cents":0}');
  cli(run, 1);
  write('refund.json', '{"cents":100}');
  assert.deepEqual(cli(run).nextSteps, []);
  cli(['init', '--host', 'pi', '--skills', 'mistake-to-guard']);
  write('refund.json', '{"cents":0}');
  cli(run, 1);
  write('truss/config.yaml', stringify({
    checks: { client: { command: ['node', '-e', 'process.exit(0)'] } },
    rules: { refunds: { paths: ['refund.json'], checks: ['client'] } },
  }));
  const result = cli(run, 1);
  assert.ok(result.results.some(item => item.id === 'client' && item.status === 'passed'));
  assert.ok(!result.nextSteps.some(item => item.action === 'rework'));
});

test('change publish 非阻断输出知识联动清单，验收失败结果同样附带提示', t => {
  const { root, cli, write, commit } = fixture(t);
  write('truss/knowledge/pub.md', [
    '---', 'title: 发布联动经验', 'status: active', 'paths: [refund.json]', 'evidence: [test/missing-evidence.js]', '---', '', '# 发布联动',
  ].join('\n'));
  write('truss/knowledge/old-pub.md', [
    '---', 'title: 已替代发布经验', 'status: superseded', 'paths: [refund.json]', 'evidence: [test/missing-old.js]', '---', '', '# 已替代',
  ].join('\n'));
  commit();
  cli(['change', 'create', 'pub', '--goal', '发布时联动知识']);
  write('refund.json', '{"cents": 100, "note": "publish"}');
  cli(['check', '--change', 'pub', '--run']);
  const expectedAffected = [{ path: 'truss/knowledge/pub.md', title: '发布联动经验', matchedFiles: ['refund.json'] }];
  const expectedStale = [{ path: 'truss/knowledge/pub.md', title: '发布联动经验',
    reviewReasons: [{ type: 'missing-evidence', path: 'test/missing-evidence.js' }] }];
  const published = cli(['change', 'publish', 'pub']);
  assert.equal(published.ok, true);
  assert.equal(published.archivedAs.endsWith('-pub'), true);
  assert.equal('settlement' in published, false);
  assert.deepEqual(published.affectedKnowledge, expectedAffected);
  assert.deepEqual(published.staleKnowledge, expectedStale);

  const again = cli(['change', 'publish', 'pub']);
  assert.equal(again.ok, true);
  assert.deepEqual(again.affectedKnowledge, expectedAffected);
  assert.deepEqual(again.staleKnowledge, expectedStale);

  cli(['change', 'create', 'pub-fail', '--goal', '业务验收失败时仍提示知识']);
  write('refund.json', '{"cents": 50}');
  const blocked = cli(['change', 'publish', 'pub-fail'], 1);
  assert.equal(blocked.errors[0].code, 'BLOCKED');
  assert.deepEqual(blocked.affectedKnowledge, expectedAffected);
  assert.deepEqual(blocked.staleKnowledge, expectedStale);
  assert.equal(existsSync(join(root, 'truss/changes/pub-fail/change.md')), true);
});

test('无知识目录或无命中时 check --change 与 publish 返回空数组', t => {
  const { cli, write } = fixture(t);
  cli(['change', 'create', 'none', '--goal', '无知识目录']);
  write('refund.json', '{"cents": 100, "note": "none"}');
  const checked = cli(['check', '--change', 'none', '--run']);
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.staleKnowledge, []);
  assert.deepEqual(checked.affectedKnowledge, []);
  const published = cli(['change', 'publish', 'none']);
  assert.equal(published.ok, true);
  assert.deepEqual(published.staleKnowledge, []);
  assert.deepEqual(published.affectedKnowledge, []);

  write('truss/knowledge/unmatched.md', [
    '---', 'title: 未命中经验', 'paths: [lib/other/**]', 'evidence: [truss/config.yaml]', '---', '', '# 未命中',
  ].join('\n'));
  cli(['change', 'create', 'unmatched', '--goal', '有知识但无命中']);
  write('refund.json', '{"cents": 100, "note": "unmatched"}');
  const unmatchedCheck = cli(['check', '--change', 'unmatched', '--run']);
  assert.equal(unmatchedCheck.ok, true);
  assert.deepEqual(unmatchedCheck.staleKnowledge, []);
  assert.deepEqual(unmatchedCheck.affectedKnowledge, []);
  const unmatchedPublish = cli(['change', 'publish', 'unmatched']);
  assert.equal(unmatchedPublish.ok, true);
  assert.deepEqual(unmatchedPublish.staleKnowledge, []);
  assert.deepEqual(unmatchedPublish.affectedKnowledge, []);
});
