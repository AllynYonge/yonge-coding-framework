import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { formatMarkdown, generateReport, parseRecords } from './review-usage.mjs'

function makeSandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'truss-review-usage-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))

  const repo = join(root, 'repo')
  const claudeDir = join(root, 'claude')
  const codexDir = join(root, 'codex')
  const piDir = join(root, 'pi')

  mkdirSync(join(repo, 'skills/truss/references'), { recursive: true })
  mkdirSync(join(repo, 'skills/truss-plan/references'), { recursive: true })
  mkdirSync(join(repo, 'skills/truss-unused/references'), { recursive: true })
  mkdirSync(join(repo, 'skills/framework-evolve'), { recursive: true })
  mkdirSync(join(repo, 'truss/evolution'), { recursive: true })
  mkdirSync(join(claudeDir, 'proj-app'), { recursive: true })
  mkdirSync(join(codexDir, '2027/01/01'), { recursive: true })
  mkdirSync(join(piDir, 'proj-app'), { recursive: true })

  writeFileSync(join(repo, 'skills/truss/SKILL.md'), '---\nname: truss\n---\n\n指引第1行\n指引第2行\n\n## 路由\n路由正文\n')
  writeFileSync(join(repo, 'skills/truss-plan/SKILL.md'), '---\nname: truss-plan\nmetadata:\n  domain: architecture\n---\nplan body\n')
  writeFileSync(join(repo, 'skills/truss-unused/SKILL.md'), '---\nname: truss-unused\nmetadata:\n  domain: review\n---\n' + 'line\n'.repeat(160))
  writeFileSync(join(repo, 'skills/framework-evolve/SKILL.md'), '---\nname: framework-evolve\n---\nevolve\n')
  writeFileSync(join(repo, 'AGENTS.md'), '<!-- truss:start -->\r\n项目指引\r\n<!-- truss:end -->\r\n')

  writeFileSync(join(repo, 'truss/evolution/records.md'), [
    '# 框架改进记录',
    '',
    '## 试用中',
    '- **[EV-001] 已超期试用项**',
    '  - 实施日期：2026-12-10',
    '  - 到期日期：2026-12-25',
    '  - 观察指标：同一版本的重复验收轮数',
    '  - 回退条件：5次未触发则回退',
    '- **[EV-002] 正常试用项**',
    '  - 实施日期：2027-01-01',
    '  - 到期日期：2027-01-15',
    '  - 回退条件：无明显帮助则回退',
    '',
    '## 观察中',
    '- **[EV-003] 达标观察项** | Seen 2×',
    '- **[EV-004] 单次观察项** | Seen 1×',
    '',
    '## 已正式采纳',
    '- **[EV-000] 初始项**',
    '',
    '## 已拒绝',
    '- **[EV-005] 拒绝项**',
  ].join('\n'))

  return { root, repo, claudeDir, codexDir, piDir }
}

test('解析改进记录中的超期试用项、达标观察项与分类计数', t => {
  const { repo } = makeSandbox(t)
  const parsed = parseRecords(join(repo, 'truss/evolution/records.md'), '2027-01-01')
  assert.equal(parsed.exists, true)
  assert.equal(parsed.trials.length, 2)
  assert.equal(parsed.trials[0].status, 'overdue')
  assert.equal(parsed.trials[1].status, 'active')
  assert.equal(parsed.watch.length, 2)
  assert.equal(parsed.watch[0].readyToPromote, true)
  assert.equal(parsed.watch[1].readyToPromote, false)
  assert.equal(parsed.adoptedCount, 1)
  assert.equal(parsed.rejectedCount, 1)
})

test('到期复盘逐项保留原定指标与回退条件，缺少指标时明确提示', t => {
  const { repo, claudeDir, codexDir, piDir } = makeSandbox(t)
  const report = generateReport({ repoRoot: repo, today: '2027-01-15', days: 1, claudeDir, codexDir, piDir })
  assert.deepEqual(report.records.overdueTrials.map(item => item.metric), ['同一版本的重复验收轮数', null])
  const md = formatMarkdown(report)
  assert.match(md, /\[EV-001\].*\n + - 观察指标：同一版本的重复验收轮数\n + - 回退条件：5次未触发则回退/)
  assert.match(md, /\[EV-002\].*\n + - 观察指标：未填\n + - 回退条件：无明显帮助则回退/)
})

test('准确区分三家宿主真实触发与系统提示词列表，区分业务项目与框架自身开发', t => {
  const { repo, claudeDir, codexDir, piDir } = makeSandbox(t)

  // Claude: 业务项目显式触发 truss-plan + 一次工具报错 + 一次用户纠正
  writeFileSync(join(claudeDir, 'proj-app', 'session1.jsonl'), [
    JSON.stringify({
      type: 'assistant',
      cwd: '/tmp/biz-app',
      timestamp: '2027-01-01T10:00:00Z',
      message: {
        content: [
          { type: 'tool_use', name: 'Skill', input: { skill: 'truss-plan' } },
          { type: 'tool_use', name: 'Bash', input: { command: 'truss check --run' } },
        ],
      },
    }),
    JSON.stringify({
      type: 'user',
      cwd: '/tmp/biz-app',
      message: { content: [{ type: 'tool_result', is_error: true, content: 'failed' }] },
    }),
    JSON.stringify({
      type: 'user',
      cwd: '/tmp/biz-app',
      message: { content: '不对，这里不用这么复杂' },
    }),
  ].join('\n'))

  // Codex: 系统消息列出所有技能（绝不能被误计），仅在自研仓库里用 exec 读 truss-unused
  writeFileSync(join(codexDir, '2027/01/01', 'rollout-1.jsonl'), [
    JSON.stringify({ type: 'session_meta', timestamp: '2027-01-01T11:00:00Z', payload: { cwd: '/tmp/biz-only-prompt' } }),
    JSON.stringify({
      type: 'response_item',
      payload: {
        type: 'message',
        role: 'developer',
        content: '- truss-unused: (file: .agents/skills/truss-unused/SKILL.md)\n- truss-plan: (file: .agents/skills/truss-plan/SKILL.md)',
      },
    }),
  ].join('\n'))

  writeFileSync(join(codexDir, '2027/01/01', 'rollout-self.jsonl'), [
    JSON.stringify({ type: 'session_meta', timestamp: '2027-01-01T11:10:00Z', payload: { cwd: repo } }),
    JSON.stringify({
      type: 'response_item',
      payload: { type: 'custom_tool_call', name: 'exec', input: 'cat skills/truss-unused/SKILL.md' },
    }),
  ].join('\n'))

  // Pi: 业务项目通过 read 读取 truss-plan/SKILL.md 并执行 truss context
  writeFileSync(join(piDir, 'proj-app', 'pi1.jsonl'), [
    JSON.stringify({ type: 'session', cwd: '/tmp/biz-pi', timestamp: '2027-01-01T12:00:00Z' }),
    JSON.stringify({
      type: 'message',
      message: {
        role: 'assistant',
        content: [
          { type: 'toolCall', name: 'read', arguments: { path: '.pi/skills/truss-plan/SKILL.md' } },
          { type: 'toolCall', name: 'bash', arguments: { command: 'truss context refund' } },
        ],
      },
    }),
  ].join('\n'))

  const report = generateReport({
    repoRoot: repo,
    days: 30,
    today: '2027-01-01',
    claudeDir,
    codexDir,
    piDir,
  })

  assert.equal(report.trussSessions.downstream, 2)
  assert.equal(report.trussSessions.selfRepo, 1)
  const planRow = report.skills.find(s => s.name === 'truss-plan')
  const unusedRow = report.skills.find(s => s.name === 'truss-unused')
  assert.equal(planRow.downstreamHits, 2)
  assert.equal(unusedRow.downstreamHits, 0)
  assert.equal(unusedRow.selfRepoHits, 1)
  assert.equal(report.cleanupCandidates.length, 1)
  assert.equal(report.cleanupCandidates[0].name, 'truss-unused')
  assert.equal(report.cliHits.check, 1)
  assert.equal(report.cliHits.context, 1)
  assert.equal(report.records.overdueTrials.length, 1)
  assert.equal(report.records.readyWatch.length, 1)
  assert.equal(report.frictionSamples.length, 1)
  assert.equal(report.frictionSamples[0].project, 'biz-app')

  const md = formatMarkdown(report)
  assert.match(md, /truss-unused/)
  assert.match(md, /EV-001/)
  assert.match(md, /EV-003/)
})

test('无前缀技能按目录名识别，声明 domain 才计为可分发', t => {
  const { repo, claudeDir, codexDir, piDir } = makeSandbox(t)
  mkdirSync(join(repo, 'skills/faster-100x'), { recursive: true })
  mkdirSync(join(repo, 'skills/project-context'), { recursive: true })
  writeFileSync(join(repo, 'skills/faster-100x/SKILL.md'), '---\nname: faster-100x\nmetadata:\n  domain: quality\n---\nbody\n')
  writeFileSync(join(repo, 'skills/project-context/SKILL.md'), '---\nname: project-context\n---\nbody\n')
  writeFileSync(join(claudeDir, 'proj-app', 'session2.jsonl'), [
    JSON.stringify({
      type: 'assistant',
      cwd: '/tmp/biz-app',
      timestamp: '2027-01-01T13:00:00Z',
      message: {
        content: [
          { type: 'tool_use', name: 'Skill', input: { skill: 'faster-100x' } },
          { type: 'tool_use', name: 'Bash', input: { command: 'cat skills/{faster-100x,project-context}/SKILL.md' } },
        ],
      },
    }),
  ].join('\n'))

  const report = generateReport({ repoRoot: repo, days: 30, today: '2027-01-01', claudeDir, codexDir, piDir })
  const faster = report.skills.find(s => s.name === 'faster-100x')
  assert.equal(faster.downstreamHits, 1)
  assert.equal(faster.distributable, true)
  assert.equal(report.skills.find(s => s.name === 'project-context').downstreamHits, 1)
  assert.equal(report.skills.find(s => s.name === 'project-context').distributable, false)
})

function dailyReport(t) {
  const { root, repo, codexDir } = makeSandbox(t)
  const time = hour => new Date(2027, 0, 2, hour).toISOString()
  function session(name, cwd, events, extra = {}) {
    writeFileSync(join(codexDir, name + '.jsonl'), [
      { type: 'session_meta', timestamp: time(-1), payload: { cwd, ...extra } },
      ...events.map(([hour, payload]) => ({ type: 'response_item', timestamp: time(hour), payload })),
    ].map(row => JSON.stringify(row)).join('\n'))
  }
  const run = cmd => ({ type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd }) })
  const report = options => generateReport({ repoRoot: repo, hosts: ['codex'], codexDir, days: 1, today: '2027-01-02', ...options })
  return { root, repo, run, session, report }
}

test('跨日只计本地自然日内的操作，保留此前的仓库身份，子会话与主会话分开', t => {
  const { repo, run, session, report } = dailyReport(t)
  session('midnight', repo, [[-1, run('truss init')], [0, run('truss check')], [24, run('truss doctor')]])
  session('child', repo, [[1, run('truss impact')]], { source: { subagent: { thread_spawn: {} } } })
  session('yesterday', repo, [[-2, run('truss context')]])
  session('rollout-review', repo, [[1, run('truss change show refund')]])
  const data = report({ excludeSession: 'review' })
  assert.equal(data.alwaysLoadedLines, 1)
  assert.deepEqual(data.cliHits, { check: 1 })
  assert.equal(data.subagentSessions, 1)
  assert.equal(data.trussSessions.selfRepo, 1)
  assert.deepEqual(data.cleanupCandidates, [])
})

test('按 Git 公共目录识别工作树，已删除的 Herdr 工作树保留来源，同名业务仓独立计数', t => {
  const { root, repo, run, session, report } = dailyReport(t)
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe' })
  git('init', '-q')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--allow-empty', '-qm', 'fixture')
  const work = join(root, 'work')
  git('worktree', 'add', '--detach', work)
  session('work', work, [[1, run('truss context')]])
  session('removed', join(root, '.herdr/worktrees/repo/branch'), [[1, run('truss context')]])
  session('other', join(root, 'other/repo'), [[1, run('truss context')]])
  assert.deepEqual(report().trussSessions, { selfRepo: 2, downstream: 1 })
})

test('按执行回执区分补跑和复用，关联交付后长反馈、产物编辑和跨会话读取', t => {
  const { repo, run, session, report } = dailyReport(t)
  const output = executed => ({ type: 'function_call_output', output: JSON.stringify({ executed, reused: executed.length ? [] : ['npm:test'] }) })
  session('first', repo, [
    [0, run('truss change create refund --goal demo')], [1, run('npm test')],
    [1, run('truss check --change refund --run')], [1, output(['npm:test'])],
    [2, { type: 'message', role: 'assistant', phase: 'final_answer', content: '已完成' }],
    [3, { type: 'message', role: 'user', content: '代码复核发现 3 个边界问题，请修复。' + '详细说明'.repeat(100) }],
    [4, { type: 'custom_tool_call', name: 'apply_patch', input: '*** Update File: truss/changes/refund/api.md' }],
    [5, run('npm test')], [5, run('truss check --change refund --run')], [5, output([])],
  ])
  session('resume', repo, [[6, run('truss change show refund')]])
  session('unrelated', repo + '-other', [[7, run('truss change show refund')]])
  session('lookup', repo, [
    [8, run("ps -Ao command | grep -E 'node --test|npm test'")],
    [8, run('truss check --run')], [8, output(['npm:test'])],
    [9, run('cat truss/changes/archive/2027-01-02-refund/api.md')],
  ])
  const data = report()
  assert.equal(data.workflow.duplicateChecks.length, 1)
  assert.equal(data.workflow.rework.length, 1)
  assert.deepEqual(data.workflow.rework[0].artifacts, ['truss/changes/refund/api.md'])
  assert.deepEqual(data.workflow.continuations.map(item => item.action), ['show', 'archive'])
  assert.equal(data.workflow.continuations[0].change, 'refund')
  assert.match(data.frictionSamples[0].userCorrections[0], /复核发现/)
  assert.match(formatMarkdown(data), /重复检查/)
})
