import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync, symlinkSync, lstatSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { doctor, init, install } from '../lib/hosts.mjs'
import { catalog } from '../lib/skills.mjs'

function workspace(t) {
  const root = mkdtempSync(join(os.tmpdir(), 'pmcoder-hosts-'))
  t.after(() => rmSync(root, { recursive: true }))
  return root
}

test('仓库宿主入口直接指向主技能和专业技能源码目录', () => {
  const root = join(import.meta.dirname, '..')
  for (const [host, dir] of [['codex', '.agents'], ['claude', '.claude']]) {
    const result = doctor(root, { host })
    assert.deepEqual(result.files.filter(file => file.status !== 'current'), [])
    const base = join(root, dir, 'skills')
    for (const name of ['pmcoder', ...catalog.map(item => 'pmcoder-' + item.id)]) {
      assert.equal(realpathSync(join(base, name)), join(root, 'skills', name))
    }
    assert.ok(readFileSync(join(root, dir, '..', host === 'codex' ? 'AGENTS.md' : 'CLAUDE.md'), 'utf8').includes('node bin/pmcoder.mjs'))
  }
})

test('首次接入生成指引与默认 Schema，重复接入保留项目定制', t => {
  const root = workspace(t)
  assert.equal(doctor(root).ok, false)
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(init(root).hosts, ['codex'])
  assert.deepEqual(readdirSync(root).sort(), ['.pmcoder', 'AGENTS.md'])
  const template = join(root, '.pmcoder/schemas/default.yaml')
  assert.equal(readFileSync(template, 'utf8'), readFileSync(join(import.meta.dirname, '../lib/default-schema.yaml'), 'utf8'))
  writeFileSync(template, 'plan.md: [proposal.md]\n')
  const file = join(root, 'AGENTS.md')
  const content = readFileSync(file, 'utf8')
  assert.ok(content.includes('pmcoder context [query] --path <path>'))
  assert.equal(init(root).files[0].status, 'current')
  assert.equal(readFileSync(template, 'utf8'), 'plan.md: [proposal.md]\n')
  assert.equal(doctor(root).ok, true)
  assert.equal(readFileSync(file, 'utf8'), content)
})

test('按宿主识别已有指令，只刷新受管段，并保护损坏的标记', t => {
  const root = workspace(t)
  const file = join(root, 'CLAUDE.md')
  const before = '项目约定\r\n'
  const after = '\r\n用户补充'
  writeFileSync(file, before + '<!-- pmcoder:start -->旧入口<!-- pmcoder:end -->' + after)
  assert.deepEqual(init(root).hosts, ['claude'])
  const content = readFileSync(file, 'utf8')
  assert.ok(content.startsWith(before) && content.endsWith(after))
  assert.ok(content.includes('pmcoder context'))
  assert.deepEqual(readdirSync(root).sort(), ['.pmcoder', 'CLAUDE.md'])
  appendFileSync(file, '<!-- pmcoder:start -->')
  assert.throws(() => init(root, { host: 'all' }), /CLAUDE.md/)
  assert.deepEqual(readdirSync(root).sort(), ['.pmcoder', 'CLAUDE.md'])
  assert.equal(readFileSync(file, 'utf8'), content + '<!-- pmcoder:start -->')
})

test('四个宿主按域和动作选装，按需加载单个专业方法', t => {
  const root = workspace(t)
  const options = { host: 'all', skills: 'product, id:api-data' }
  const ids = catalog.filter(entry => entry.domain === 'product' || entry.id === 'api-data').map(entry => entry.id)
  assert.deepEqual(install(root, options).skills, ids)
  for (const dir of ['.agents', '.claude', '.pi', '.opencode']) {
    const folder = join(root, dir, 'skills')
    const expected = ['pmcoder', ...ids.map(id => 'pmcoder-' + id)]
    assert.deepEqual(readdirSync(folder).sort(), expected.sort())
    const content = readFileSync(join(folder, 'pmcoder-api-data', 'SKILL.md'), 'utf8')
    assert.match(content, /^---\nname: pmcoder-api-data\n/)
    assert.ok(content.includes(catalog.find(entry => entry.id === 'api-data').description))
    assert.match(content, /幂等键作用域/)
    assert.match(readFileSync(join(folder, 'pmcoder/references/publication.md'), 'utf8'), /归档与长期规范同步/)
  }
  assert.ok(install(root, options).files.every(file => file.status === 'current'))
  assert.equal(init(root, options).files.filter(file => file.path.endsWith('.md')).length, 2)
  assert.equal(doctor(root, options).ok, true)
})

test('四宿主诊断并补齐架构技能引用的主技能资料，重装保护人工定制', t => {
  const root = workspace(t)
  const options = { host: 'all', skills: 'id:architecture' }
  init(root, options)
  install(root, options)
  const resource = 'references/artifact-scope.md'
  const original = readFileSync(join(import.meta.dirname, '../skills/pmcoder', resource))
  const copies = ['.agents', '.claude', '.pi', '.opencode'].map(dir => join(root, dir, 'skills/pmcoder-architecture', resource))
  for (const path of copies) rmSync(path)
  const missing = doctor(root, options)
  assert.equal(missing.ok, false)
  assert.deepEqual(missing.files.filter(file => file.status !== 'current'), copies.map(path => ({ path, status: 'missing' })))
  install(root)
  for (const path of copies) {
    assert.ok(lstatSync(path).isFile(), path)
    assert.ok(readFileSync(path).equals(original), path)
  }
  assert.equal(doctor(root, options).ok, true)

  for (const path of copies) writeFileSync(path, '项目定制')
  const customized = doctor(root, options)
  assert.equal(customized.ok, false)
  assert.deepEqual(customized.files.filter(file => file.status !== 'current'), copies.map(path => ({ path, status: 'conflict' })))
  assert.throws(() => install(root), /artifact-scope/)
  for (const path of copies) assert.equal(readFileSync(path, 'utf8'), '项目定制')
})

test('默认安装首次分发全部技能，重装只修复各宿主选装的内容', t => {
  const fresh = workspace(t)
  assert.deepEqual(install(fresh).skills, catalog.map(item => item.id))
  const root = workspace(t)
  install(root, { host: 'codex', skills: 'api-data' })
  install(root, { host: 'claude', skills: 'prd' })
  mkdirSync(join(root, '.pi'))
  rmSync(join(root, '.agents/skills/pmcoder-api-data'), { recursive: true })
  assert.deepEqual(install(root).skills, ['api-data', 'prd'])
  assert.deepEqual(readdirSync(join(root, '.agents/skills')).sort(), ['pmcoder', 'pmcoder-api-data'])
  assert.deepEqual(readdirSync(join(root, '.claude/skills')).sort(), ['pmcoder', 'pmcoder-prd'])
  assert.deepEqual(readdirSync(join(root, '.pi')), [])
  assert.ok(install(root).files.every(file => file.status === 'current'))
})

test('刷新旧受管入口并保留同目录的用户资料', t => {
  const root = workspace(t)
  const options = { skills: 'api-data' }
  install(root, options)
  const dir = join(root, '.agents/skills/pmcoder-api-data')
  const path = join(dir, 'SKILL.md')
  const original = readFileSync(path, 'utf8')
  const old = '旧方法\n'
  writeFileSync(path, `${old}<!-- pmcoder:sha256 ${hash('sha256', old)} -->\n`)
  writeFileSync(join(dir, 'notes.md'), '个人补充')
  assert.ok(doctor(root).files.some(file => file.path === path && file.status === 'outdated'))
  assert.ok(install(root, options).files.some(file => file.path === path && file.status === 'updated'))
  assert.equal(readFileSync(path, 'utf8'), original)
  assert.equal(readFileSync(join(dir, 'notes.md'), 'utf8'), '个人补充')
})

test('技能冲突时整批停止，诊断与重试保留用户定制', t => {
  const root = workspace(t)
  const options = { skills: 'api-data' }
  const dir = join(root, '.agents/skills')
  const file = join(dir, 'pmcoder-api-data/SKILL.md')
  install(root, options)
  appendFileSync(file, '用户定制')
  const content = readFileSync(file, 'utf8')
  assert.throws(() => install(root, { skills: 'prd,api-data' }), /pmcoder-api-data/)
  assert.deepEqual(readdirSync(dir).sort(), ['pmcoder', 'pmcoder-api-data'])
  assert.ok(doctor(root).files.some(entry => entry.path === file && entry.status === 'conflict'))
  assert.equal(readFileSync(file, 'utf8'), content)
})

test('拒绝无效选择并区分同名领域和动作', t => {
  const root = workspace(t)
  assert.throws(() => install(root, { host: 'unknown' }), /unknown/)
  assert.throws(() => install(root, { skills: 'contracts,unknown' }), /unknown/)
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(install(root, { skills: 'contracts' }).skills, ['api-data', 'implspec'])
  assert.deepEqual(install(root, { skills: 'id:architecture' }).skills, ['architecture'])
  assert.ok(install(root, { skills: 'architecture' }).skills.includes('poc'))
})

test('选装后按各宿主给出缺失实施能力的准确续装参数', t => {
  const root = workspace(t)
  init(root, { host: 'all' })
  install(root, { host: 'codex', skills: 'api-data' })
  install(root, { host: 'claude', skills: 'apply' })
  const { handoffs } = doctor(root, { host: 'all', skills: 'id:apply' })
  assert.equal(handoffs.some(item => item.host === 'claude'), false)
  assert.deepEqual(handoffs.find(item => item.host === 'codex').command,
    ['pmcoder', 'install', '--host', 'codex', '--skills', 'id:apply', '--root', root])
})

test('全局安装与诊断使用独立的宿主目录', t => {
  const root = workspace(t)
  const userDir = workspace(t)
  t.mock.method(os, 'homedir', () => userDir)
  const options = { global: true, host: 'all', skills: 'id:api-data' }
  install(root, options)
  for (const dir of ['.agents', '.claude', '.pi/agent', '.config/opencode']) {
    assert.deepEqual(readdirSync(join(userDir, dir, 'skills')).sort(), ['pmcoder', 'pmcoder-api-data'])
  }
  assert.equal(doctor(root, options).ok, true)
  assert.deepEqual(readdirSync(root), [])
})

test('默认诊断和刷新覆盖项目内所有已受管指引', t => {
  const root = workspace(t)
  init(root, { host: 'all' })
  const file = join(root, 'CLAUDE.md')
  writeFileSync(file, '项目约定\n<!-- pmcoder:start -->旧入口<!-- pmcoder:end -->')
  assert.equal(doctor(root).ok, false)
  install(root)
  assert.match(readFileSync(file, 'utf8'), /^项目约定[\s\S]*pmcoder context/)
  assert.equal(doctor(root, { host: 'all' }).ok, true)
})

test('首次初始化可创建指引别名的项目内目标，拒绝项目外目标', t => {
  const root = workspace(t)
  const alias = join(root, 'AGENTS.md')
  symlinkSync('CLAUDE.md', alias)
  assert.equal(init(root, { host: 'all' }).files.filter(file => file.path.endsWith('.md')).length, 1)
  assert.ok(lstatSync(alias).isSymbolicLink())
  assert.equal(doctor(root).ok, true)
  const other = workspace(t)
  symlinkSync(join(root, 'missing.md'), join(other, 'AGENTS.md'))
  assert.throws(() => init(other), { code: 'LINK' })
})

test('跨两层指引别名创建目标，循环引用返回 LINK', t => {
  const root = workspace(t)
  symlinkSync('guide.md', join(root, 'AGENTS.md'))
  symlinkSync('CLAUDE.md', join(root, 'guide.md'))
  init(root)
  assert.match(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), /pmcoder context/)
  const cycle = workspace(t)
  symlinkSync('guide.md', join(cycle, 'AGENTS.md'))
  symlinkSync('AGENTS.md', join(cycle, 'guide.md'))
  assert.throws(() => init(cycle), { code: 'LINK' })
})

test('移除自管技能后只核对用户选装的动作', t => {
  const root = workspace(t)
  const dir = join(root, '.agents/skills')
  const target = join(root, 'dotfiles')
  mkdirSync(dir, { recursive: true })
  mkdirSync(target)
  writeFileSync(join(target, 'SKILL.md'), '自管 PRD')
  const link = join(dir, 'pmcoder-prd')
  symlinkSync(target, link)
  t.mock.method(os, 'homedir', () => root)
  const options = { global: true, host: 'codex' }
  install(root, { ...options, skills: 'api-data' })
  assert.deepEqual(doctor(root, options).skills, ['api-data'])
  rmSync(link)
  assert.equal(doctor(root, options).ok, true)
})

test('全局安装可通过宿主父目录软链首次创建技能目录', t => {
  const userDir = workspace(t)
  const dotfiles = workspace(t)
  t.mock.method(os, 'homedir', () => userDir)
  symlinkSync(dotfiles, join(userDir, '.claude'))
  const options = { global: true, host: 'claude' }
  install(userDir, { ...options, skills: 'api-data' })
  assert.deepEqual(readdirSync(join(dotfiles, 'skills')).sort(), ['pmcoder', 'pmcoder-api-data'])
  assert.equal(doctor(userDir, options).ok, true)
})

test('按单个技能链接的 dotfiles 保持软链和用户内容', t => {
  const userDir = workspace(t)
  t.mock.method(os, 'homedir', () => userDir)
  const dir = join(userDir, '.agents/skills')
  const linked = join(dir, 'pmcoder-api-data')
  const target = join(userDir, 'dotfiles/api-data')
  mkdirSync(dir, { recursive: true })
  mkdirSync(target, { recursive: true })
  symlinkSync(target, linked)
  const options = { global: true, host: 'codex' }
  install(userDir, { ...options, skills: 'api-data' })
  assert.equal(doctor(userDir, options).ok, true)
  const file = join(target, 'SKILL.md')
  writeFileSync(file, '自管技能')
  assert.ok(doctor(userDir, options).files.some(item => item.status === 'external'))
  install(userDir, options)
  assert.equal(readFileSync(file, 'utf8'), '自管技能')
  assert.ok(lstatSync(linked).isSymbolicLink())
})

test('指引别名只更新一次，越界目标禁止写入', t => {
  const root = workspace(t)
  const file = join(root, 'CLAUDE.md')
  writeFileSync(file, '用户约定')
  symlinkSync('CLAUDE.md', join(root, 'AGENTS.md'))
  assert.equal(init(root, {host:'all'}).files.filter(file => file.path.endsWith('.md')).length, 1)
  assert.equal(doctor(root, {host:'all'}).ok, true)
  assert.ok(lstatSync(join(root, 'AGENTS.md')).isSymbolicLink())
  const outside = workspace(t)
  symlinkSync(file, join(outside, 'AGENTS.md'))
  assert.throws(() => init(outside))
});

test('诊断报告运行环境，缺少可选工具不影响接入结果', t => {
  const root = workspace(t)
  init(root)
  install(root, { skills: 'api-data' })
  const result = doctor(root)
  assert.equal(result.ok, true)
  const ids = result.environment.map(check => check.id)
  assert.deepEqual(ids, ['node', 'browser', 'uv'])
  assert.equal(result.environment.find(check => check.id === 'node').required, true)
  for (const check of result.environment.filter(item => !item.ok)) {
    assert.equal(check.required, false)
    assert.ok(check.fix)
  }
  const file = join(root, '.pmcoder')
  rmSync(file, { recursive: true })
  writeFileSync(file, 'x')
  const blocked = doctor(root)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.environment.find(check => check.id === 'workspace').required, true)
  rmSync(file)
  symlinkSync(join(root, 'missing'), file)
  assert.equal(doctor(root).ok, false)
})

test('全局软链技能目录按已安装子集诊断，更新保持子集并刷新指引', t => {
  const homeDir = workspace(t)
  const root = workspace(t)
  t.mock.method(os, 'homedir', () => homeDir)
  mkdirSync(join(homeDir,'.agents'))
  mkdirSync(join(homeDir,'dotfiles'))
  symlinkSync('../dotfiles',join(homeDir,'.agents/skills'))
  const options = {global:true, host:'codex'}
  assert.equal(doctor(root,options).ok,false)
  install(root,{...options,skills:'api-data'})
  assert.equal(doctor(root,options).ok,true)
  assert.deepEqual(doctor(root,options).skills,['api-data'])
  install(root,options)
  assert.equal(readdirSync(join(homeDir,'dotfiles')).length,2)
  init(root)
  install(root,{skills:'api-data'})
  writeFileSync(join(root,'AGENTS.md'),'用户\n<!-- pmcoder:start -->旧指引<!-- pmcoder:end -->')
  install(root)
  assert.equal(doctor(root).ok,true)
  assert.equal(readdirSync(join(root,'.agents/skills')).length,2)
  rmSync(join(root,'.agents/skills/pmcoder-api-data/SKILL.md'))
  assert.equal(doctor(root).ok, false)
  assert.match(readFileSync(join(root,'AGENTS.md'),'utf8'), /^用户\n.*[\s\S]*pmcoder context/)
})
