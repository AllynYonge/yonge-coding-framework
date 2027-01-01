import assert from 'node:assert/strict'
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
  writeFileSync(join(repo, 'skills/truss-plan/SKILL.md'), '---\nname: truss-plan\n---\nplan body\n')
  writeFileSync(join(repo, 'skills/truss-unused/SKILL.md'), '---\nname: truss-unused\n---\n' + 'line\n'.repeat(160))
  writeFileSync(join(repo, 'skills/framework-evolve/SKILL.md'), '---\nname: framework-evolve\n---\nevolve\n')

  writeFileSync(join(repo, 'truss/evolution/records.md'), [
    '# 框架改进记录',
    '',
    '## 试用中',
    '- **[EV-001] 已超期试用项**',
    '  - 实施日期：2026-12-10',
    '  - 到期日期：2026-12-25',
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
