import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { appendFileSync, cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const repo = join(import.meta.dirname, '..')
const scope = 'references/artifact-scope.md'
const script = 'scripts/sync-skills.mjs'

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'truss-resources-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const file of ['lib', script, 'CLAUDE.md', 'skills/truss', 'skills/truss-architecture',
    'skills/truss-plan/scripts/check-plan.mjs', 'skills/project-context/SKILL.md', 'skills/framework-evolve/SKILL.md']) {
    cpSync(join(repo, file), join(root, file), { recursive: true, verbatimSymlinks: true })
  }
  symlinkSync(join(repo, 'node_modules'), join(root, 'node_modules'), 'dir')
  const main = join(root, 'skills/truss')
  const skill = join(root, 'skills/truss-architecture')
  const copy = join(skill, scope)
  const index = join(skill, '.truss-files.json')
  appendFileSync(join(skill, 'SKILL.md'), `\n[资料归属](${scope})\n`)
  rmSync(copy, { force: true })
  rmSync(index, { force: true })
  return { root, main, skill, copy, index, entry: join(skill, 'SKILL.md'), source: join(main, scope) }
}

test('架构技能递归解析 Markdown 引用，循环和锚点去重，同路径自有资料优先', async t => {
  const { root, main, skill, source } = fixture(t)
  const adr = 'references/adr.md'
  const detail = 'references/detail.md'
  writeFileSync(join(main, adr), '主技能的 ADR')
  writeFileSync(source, '[说明](detail.md) [再读](detail.md#section) [决策](adr.md)')
  writeFileSync(join(main, detail), '[返回](artifact-scope.md)')
  const { assets } = await import(pathToFileURL(join(root, 'lib/skills.mjs')))
  const files = assets('architecture')
  assert.equal(files.get(adr), join(skill, adr))
  assert.deepEqual(new Map([...files].filter(([, path]) => path.startsWith(main + sep))),
    new Map([[scope, source], [detail, join(main, detail)]]))
})

for (const target of ['references/missing.md', '../truss/' + scope]) {
  test('架构技能拒绝缺失或越界的资料引用：' + target, async t => {
    const { root, entry } = fixture(t)
    appendFileSync(entry, `\n[资料](${target})\n`)
    const { assets } = await import(pathToFileURL(join(root, 'lib/skills.mjs')))
    assert.throws(() => assets('architecture'), error => error.code === 'RESOURCE' && error.message.includes(target))
  })
}

test('源码同步按摘要刷新单文件副本，检查只读，保护定制并清理失去引用的副本', t => {
  const { root, entry, source, copy, index } = fixture(t)
  function sync({ check = false, problem } = {}) {
    const args = check ? [script, '--check'] : [script]
    const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
    assert.equal(status, problem ? 1 : 0, stderr || stdout)
    const result = JSON.parse(stdout)
    assert.equal(result.ok, !problem, stdout)
    if (problem) assert.ok(result.errors.some(error => error.path === copy && error.status === problem), stdout)
  }
  function verifyCopy() {
    assert.ok(lstatSync(copy).isFile())
    assert.deepEqual(readFileSync(copy), readFileSync(source))
    assert.deepEqual(JSON.parse(readFileSync(index, 'utf8')), { [scope]: hash('sha256', readFileSync(source)) })
  }

  sync()
  verifyCopy()
  sync({ check: true })
  const original = readFileSync(copy)
  writeFileSync(source, '上游更新')
  sync({ check: true, problem: 'outdated' })
  assert.deepEqual(readFileSync(copy), original)
  sync()
  verifyCopy()

  writeFileSync(copy, '本地定制')
  sync({ problem: 'conflict' })
  assert.equal(readFileSync(copy, 'utf8'), '本地定制')
  writeFileSync(copy, readFileSync(source))
  writeFileSync(entry, readFileSync(entry, 'utf8').replace(`[资料归属](${scope})`, '资料归属'))
  sync()
  assert.equal(existsSync(copy), false)
  if (existsSync(index)) assert.deepEqual(JSON.parse(readFileSync(index, 'utf8')), {})
  assert.equal(readFileSync(source, 'utf8'), '上游更新')
  sync({ check: true })
})
