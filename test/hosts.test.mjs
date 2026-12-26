import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, symlinkSync, lstatSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { doctor, init, install, update } from '../lib/hosts.mjs'
import catalog from '../domains/catalog.json' with { type: 'json' }

function workspace(t) {
  const root = mkdtempSync(join(os.tmpdir(), 'pmcoder-hosts-'))
  t.after(() => rmSync(root, { recursive: true }))
  return root
}

test('首次接入只生成项目入口，重复接入与诊断均保留内容', t => {
  const root = workspace(t)
  assert.equal(doctor(root).ok, false)
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(init(root).hosts, ['codex'])
  assert.deepEqual(readdirSync(root), ['AGENTS.md'])
  const file = join(root, 'AGENTS.md')
  const content = readFileSync(file, 'utf8')
  for (const command of ['skill <id>', 'context [query] --path <path>', 'impact', 'check --run', 'task list', 'task create <name> --goal <目标>', 'task show <name>', 'task finish <name>']) {
    assert.ok(content.includes('pmcoder ' + command), command)
  }
  assert.equal(init(root).files[0].status, 'current')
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
  assert.ok(content.includes('pmcoder skill'))
  assert.deepEqual(readdirSync(root), ['CLAUDE.md'])
  appendFileSync(file, '<!-- pmcoder:start -->')
  assert.throws(() => init(root, { host: 'all' }), /CLAUDE.md/)
  assert.deepEqual(readdirSync(root), ['CLAUDE.md'])
  assert.equal(readFileSync(file, 'utf8'), content + '<!-- pmcoder:start -->')
})

test('四个宿主按域和动作选装，按需加载单个专业方法', t => {
  const root = workspace(t)
  const options = { host: 'all', skills: 'product, api, prd' }
  const ids = catalog.filter(entry => entry.domain === 'product' || entry.id === 'api').map(entry => entry.id)
  assert.deepEqual(install(root, options).skills, ids)
  for (const dir of ['.agents', '.claude', '.pi', '.opencode']) {
    const folder = join(root, dir, 'skills')
    const expected = ['pmcoder', ...ids.map(id => 'pmcoder-' + id)]
    assert.deepEqual(readdirSync(folder).sort(), expected.sort())
    const content = readFileSync(join(folder, 'pmcoder-api', 'SKILL.md'), 'utf8')
    assert.match(content, /^---\nname: pmcoder-api\n/)
    assert.ok(content.includes(catalog.find(entry => entry.id === 'api').description))
    assert.match(content, /pmcoder skill api/)
    assert.doesNotMatch(content, /pmcoder skill prd/)
  }
  assert.ok(install(root, options).files.every(file => file.status === 'current'))
  assert.equal(init(root, options).files.length, 2)
  assert.equal(doctor(root, options).ok, true)
})

test('刷新旧受管入口并保留同目录的用户资料', t => {
  const root = workspace(t)
  const options = { skills: 'api' }
  install(root, options)
  const dir = join(root, '.agents/skills/pmcoder-api')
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
  const options = { skills: 'api' }
  const dir = join(root, '.agents/skills')
  const file = join(dir, 'pmcoder-api/SKILL.md')
  install(root, options)
  appendFileSync(file, '用户定制')
  const content = readFileSync(file, 'utf8')
  assert.throws(() => install(root, { skills: 'prd,api' }), /pmcoder-api/)
  assert.deepEqual(readdirSync(dir).sort(), ['pmcoder', 'pmcoder-api'])
  assert.ok(doctor(root).files.some(entry => entry.path === file && entry.status === 'conflict'))
  assert.equal(readFileSync(file, 'utf8'), content)
})

test('拒绝无效选择并区分同名领域和动作', t => {
  const root = workspace(t)
  assert.throws(() => install(root, { host: 'unknown' }), /unknown/)
  assert.throws(() => install(root, { skills: 'api,unknown' }), /unknown/)
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(install(root, { skills: 'id:architecture' }).skills, ['architecture'])
  assert.ok(install(root, { skills: 'architecture' }).skills.includes('poc'))
})

test('全局安装与诊断使用独立的宿主目录', t => {
  const root = workspace(t)
  const userDir = workspace(t)
  t.mock.method(os, 'homedir', () => userDir)
  const options = { global: true, host: 'all', skills: 'api' }
  install(root, options)
  for (const dir of ['.agents', '.claude', '.pi/agent', '.config/opencode']) {
    assert.deepEqual(readdirSync(join(userDir, dir, 'skills')).sort(), ['pmcoder', 'pmcoder-api'])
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
  update(root)
  assert.match(readFileSync(file, 'utf8'), /^项目约定[\s\S]*pmcoder check/)
  assert.equal(doctor(root, { host: 'all' }).ok, true)
})

test('首次初始化可创建指引别名的项目内目标，拒绝项目外目标', t => {
  const root = workspace(t)
  const alias = join(root, 'AGENTS.md')
  symlinkSync('CLAUDE.md', alias)
  assert.equal(init(root, { host: 'all' }).files.length, 1)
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
  assert.match(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), /pmcoder check/)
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
  install(root, { ...options, skills: 'api' })
  assert.deepEqual(doctor(root, options).skills, ['api'])
  rmSync(link)
  assert.equal(doctor(root, options).ok, true)
})

test('全局安装可通过宿主父目录软链首次创建技能目录', t => {
  const userDir = workspace(t)
  const dotfiles = workspace(t)
  t.mock.method(os, 'homedir', () => userDir)
  symlinkSync(dotfiles, join(userDir, '.claude'))
  const options = { global: true, host: 'claude' }
  install(userDir, { ...options, skills: 'api' })
  assert.deepEqual(readdirSync(join(dotfiles, 'skills')).sort(), ['pmcoder', 'pmcoder-api'])
  assert.equal(doctor(userDir, options).ok, true)
})

test('按单个技能链接的 dotfiles 保持软链和用户内容', t => {
  const userDir = workspace(t)
  t.mock.method(os, 'homedir', () => userDir)
  const dir = join(userDir, '.agents/skills')
  const linked = join(dir, 'pmcoder-api')
  const target = join(userDir, 'dotfiles/api')
  mkdirSync(dir, { recursive: true })
  mkdirSync(target, { recursive: true })
  symlinkSync(target, linked)
  const options = { global: true, host: 'codex' }
  install(userDir, { ...options, skills: 'api' })
  assert.equal(doctor(userDir, options).ok, true)
  const file = join(target, 'SKILL.md')
  writeFileSync(file, '自管技能')
  assert.ok(doctor(userDir, options).files.some(item => item.status === 'external'))
  update(userDir, options)
  assert.equal(readFileSync(file, 'utf8'), '自管技能')
  assert.ok(lstatSync(linked).isSymbolicLink())
})

test('指引别名只更新一次，越界目标禁止写入', t => {
  const root = workspace(t)
  const file = join(root, 'CLAUDE.md')
  writeFileSync(file, '用户约定')
  symlinkSync('CLAUDE.md', join(root, 'AGENTS.md'))
  assert.equal(init(root, {host:'all'}).files.length, 1)
  assert.equal(doctor(root, {host:'all'}).ok, true)
  assert.ok(lstatSync(join(root, 'AGENTS.md')).isSymbolicLink())
  const outside = workspace(t)
  symlinkSync(file, join(outside, 'AGENTS.md'))
  assert.throws(() => init(outside))
});

test('全局软链技能目录按已安装子集诊断，更新保持子集并刷新指引', t => {
  const homeDir = workspace(t)
  const root = workspace(t)
  t.mock.method(os, 'homedir', () => homeDir)
  mkdirSync(join(homeDir,'.agents'))
  mkdirSync(join(homeDir,'dotfiles'))
  symlinkSync('../dotfiles',join(homeDir,'.agents/skills'))
  const options = {global:true, host:'codex'}
  assert.equal(doctor(root,options).ok,false)
  install(root,{...options,skills:'api'})
  assert.equal(doctor(root,options).ok,true)
  assert.deepEqual(doctor(root,options).skills,['api'])
  update(root,options)
  assert.equal(readdirSync(join(homeDir,'dotfiles')).length,2)
  init(root)
  install(root,{skills:'api'})
  writeFileSync(join(root,'AGENTS.md'),'用户\n<!-- pmcoder:start -->旧指引<!-- pmcoder:end -->')
  update(root)
  assert.equal(doctor(root).ok,true)
  assert.equal(readdirSync(join(root,'.agents/skills')).length,2)
  rmSync(join(root,'.agents/skills/pmcoder-api/SKILL.md'))
  assert.equal(doctor(root).ok, false)
  assert.match(readFileSync(join(root,'AGENTS.md'),'utf8'), /^用户\n.*[\s\S]*pmcoder check/)
})
