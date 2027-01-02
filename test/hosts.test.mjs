import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync, symlinkSync, lstatSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { doctor, init, promptSkills, shouldPromptSkills } from '../lib/hosts.mjs'
import { catalog, skillsRoot } from '../lib/skills.mjs'

const guideBody = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .filter(line => line !== '<!-- truss:start -->' && line !== '<!-- truss:end -->')
  .join('\n').trim()
const guideBlock = `<!-- truss:start -->\n${guideBody}\n<!-- truss:end -->`
const guideSourcePath = realpathSync(join(import.meta.dirname, '../AGENTS.md'))
const emptyHome = realpathSync(mkdtempSync(join(os.tmpdir(), 'truss-empty-home-')))
let activeHome = emptyHome
const originalHomedir = os.homedir
test.before(() => {
  os.homedir = () => activeHome
})
test.beforeEach(() => {
  activeHome = emptyHome
})
test.after(() => {
  os.homedir = originalHomedir
  rmSync(emptyHome, { recursive: true, force: true })
})

function workspace(t) {
  const root = realpathSync(mkdtempSync(join(os.tmpdir(), 'truss-hosts-')))
  t.after(() => rmSync(root, { recursive: true }))
  return root
}

test('仓库宿主入口直接指向主技能和专业技能源码目录', () => {
  const root = join(import.meta.dirname, '..')
  for (const [host, dir] of [['codex', '.agents'], ['claude', '.claude'], ['pi', '.pi']]) {
    const result = doctor(root, { host })
    assert.deepEqual(result.files.filter(file => file.status !== 'current'), [])
    const base = join(root, dir, 'skills')
    for (const name of ['truss', ...catalog.map(item => item.dir)]) {
      assert.equal(realpathSync(join(base, name)), join(root, 'skills', name))
    }
  }
})

test('Git 项目只忽略所选宿主的 Truss 技能，规则对目录软链接生效', t => {
  const root = workspace(t)
  const outside = workspace(t)
  const path = join(root, '.gitignore')
  const options = { host: 'claude', skills: 'prd' }
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: root }).status, 0)
  const run = () => init(root, options).files.find(file => file.path === path)
  assert.deepEqual(run(), { path, status: 'created' })
  const before = readFileSync(path)
  assert.equal(before.toString(), '.claude/skills/truss\n.claude/skills/truss-*\n')
  assert.deepEqual(run(), { path, status: 'current' })
  assert.deepEqual(readFileSync(path), before)

  for (const name of ['truss', 'truss-prd', 'custom-skill']) {
    const relative = '.claude/skills/' + name
    const external = join(outside, name)
    if (name === 'custom-skill') mkdirSync(external)
    else renameSync(join(root, relative), external)
    symlinkSync(external, join(root, relative))
    const result = spawnSync('git', ['check-ignore', '-q', '--', relative], { cwd: root })
    assert.equal(result.status, name === 'custom-skill' ? 1 : 0, relative)
  }
})

test('项目和全局软链按已装子集重跑，诊断给出同范围的续装命令', t => {
  for (const global of [false, true]) {
    const root = workspace(t)
    activeHome = workspace(t)
    const target = global ? activeHome : root
    const folder = global ? '.pi/agent/skills' : '.pi/skills'
    const base = join(target, folder)
    const options = { host: 'pi', global }
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: root }).status, 0)
    const source = join(skillsRoot, 'truss/SKILL.md')
    const before = readFileSync(source)
    init(root, { ...options, skills: 'prd', link: true })
    for (const link of [true, false]) {
      const result = init(root, { ...options, link })
      assert.deepEqual(result.skills, ['prd'])
      assert.ok(result.files.every(file => file.status === 'current'))
    }
    assert.deepEqual(readFileSync(source), before)
    assert.deepEqual(readdirSync(base).sort(), ['truss', 'truss-prd'])
    for (const name of ['truss', 'truss-prd']) {
      assert.equal(readlinkSync(join(base, name)), join(skillsRoot, name))
      if (!global) assert.equal(spawnSync('git', ['check-ignore', join(folder, name)], { cwd: root }).status, 0)
    }
    if (global) assert.deepEqual(readdirSync(root), ['.git'])
    const report = doctor(root, options)
    assert.equal(report.ok, true)
    assert.deepEqual(report.skills, ['prd'])
    assert.ok(report.files.every(file => file.status === 'current'))
    const { command } = report.handoffs.find(item => item.id === 'apply')
    assert.deepEqual(command, ['truss', 'init', '--host', 'pi', '--skills', 'id:apply', '--link', ...(global ? ['--global'] : ['--root', root])])
    const run = spawnSync(process.execPath, [join(import.meta.dirname, '../bin/truss.mjs'), ...command.slice(1)],
      { cwd: root, env: { ...process.env, HOME: activeHome } })
    assert.equal(run.status, 0, String(run.stdout))
    assert.equal(readlinkSync(join(base, 'truss-apply')), join(skillsRoot, 'truss-apply'))
  }
})

test('切换复制版及遇到文件、目录、错链或悬空链接时整批不写入', t => {
  const root = workspace(t)
  const base = join(root, '.agents/skills')
  const options = { link: true, skills: 'prd,apply' }
  init(root, { skills: 'prd' })
  const copy = join(base, 'truss/SKILL.md')
  const original = readFileSync(copy)
  assert.throws(() => init(root, options), /切换安装方式/)
  assert.deepEqual(readFileSync(copy), original)
  assert.equal(existsSync(join(base, 'truss-apply')), false)
  renameSync(base, join(root, 'backup'))
  init(root, { link: true, skills: 'prd' })
  const path = join(base, 'truss-prd')
  for (const create of [
    () => writeFileSync(path, '用户文件'),
    () => mkdirSync(path),
    () => symlinkSync(join(skillsRoot, 'truss-apply'), path),
    () => symlinkSync(join(root, 'missing'), path),
  ]) {
    rmSync(path, { recursive: true })
    create()
    const report = doctor(root)
    assert.equal(report.ok, false)
    assert.equal(report.handoffs.find(item => item.id === 'prd').status, 'conflict')
    assert.throws(() => init(root, options), /truss-prd/)
    assert.equal(existsSync(join(base, 'truss-apply')), false)
  }
})

test('项目指引软链指向框架技能时禁止写入源码', t => {
  const root = workspace(t)
  symlinkSync(join(skillsRoot, 'truss/SKILL.md'), join(root, 'AGENTS.md'))
  assert.throws(() => init(root, { link: true }), /入口冲突/)
  assert.equal(existsSync(join(root, 'truss')), false)
})

test('工作树保留已有规则和原文，仅补换行与缺失规则', t => {
  const root = workspace(t)
  writeFileSync(join(root, '.git'), 'gitdir: ../repo/.git/worktrees/example\n')
  const path = join(root, '.gitignore')
  const original = '# local\r\n  .agents/skills/truss  \r\nbuild/'
  writeFileSync(path, original)
  const options = { host: ['codex', 'pi', 'opencode'], skills: 'prd' }
  const run = () => init(root, options).files.find(file => file.path === path)
  assert.deepEqual(run(), { path, status: 'updated' })
  const expected = original + '\n.agents/skills/truss-*\n.pi/skills/truss\n.pi/skills/truss-*\n.opencode/skills/truss\n.opencode/skills/truss-*\n'
  assert.equal(readFileSync(path, 'utf8'), expected)
  writeFileSync(path, expected.trimEnd())
  assert.deepEqual(run(), { path, status: 'current' })
  assert.equal(readFileSync(path, 'utf8'), expected.trimEnd())
})

test('非 Git 项目和仅初始化配置的 Git 项目不写忽略规则', t => {
  const root = workspace(t)
  init(root, { host: 'claude', skills: 'prd' })
  assert.equal(existsSync(join(root, '.gitignore')), false)
  mkdirSync(join(root, '.git'))
  init(root, { host: 'all', skills: 'none' })
  assert.equal(existsSync(join(root, '.gitignore')), false)
})

test('框架源码仓安装技能链接时保留 .gitignore', async t => {
  const root = workspace(t)
  for (const path of ['lib', 'skills/truss', 'skills/truss-plan', 'CLAUDE.md']) {
    cpSync(join(import.meta.dirname, '..', path), join(root, path), { recursive: true })
  }
  symlinkSync(join(import.meta.dirname, '../node_modules'), join(root, 'node_modules'))
  mkdirSync(join(root, '.git'))
  const path = join(root, '.gitignore')
  writeFileSync(path, 'node_modules/')
  const source = await import(join(root, 'lib/hosts.mjs'))
  const result = source.init(root, { host: 'codex', skills: 'plan' })
  assert.ok(lstatSync(join(root, '.agents/skills/truss')).isSymbolicLink())
  assert.ok(!result.files.some(file => file.path === path))
  assert.equal(readFileSync(path, 'utf8'), 'node_modules/')
})

test('首次接入生成指引、默认 Schema 与全部技能，重复接入保留项目定制', t => {
  const root = workspace(t)
  assert.equal(doctor(root).ok, false)
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(init(root).hosts, ['codex'])
  assert.deepEqual(readdirSync(root).sort(), ['.agents', 'AGENTS.md', 'truss'])
  const template = join(root, 'truss/schemas/default.yaml')
  assert.equal(readFileSync(template, 'utf8'), readFileSync(join(import.meta.dirname, '../lib/default-schema.yaml'), 'utf8'))
  writeFileSync(template, 'plan.md: [proposal.md]\n')
  const file = join(root, 'AGENTS.md')
  const content = readFileSync(file, 'utf8')
  const skill = name => readFileSync(join(root, '.agents/skills', name, 'SKILL.md'), 'utf8')
  const main = skill('truss')
  assert.equal(content, guideBlock + '\n')
  assert.match(content, /开发流程.*明确目标.*truss context.*读取 `truss` 主技能.*truss check.*交付与维护/s)
  assert.match(content, /一次性局部小修.*直接.*验证.*影响.*开发流程/)
  assert.match(content, /已有变更.*接续/)
  assert.match(content, /单项.*专业技能.*停止/)
  assert.doesNotMatch(content, /truss change schema/)
  assert.match(main, /用户要求跟踪.*创建 Change/)
  assert.match(main, /受跟踪变更按 `truss-apply`/)
  for (const guide of [main, skill('truss-apply')]) {
    assert.match(guide, /已知名称直接用 `truss change show <name>`/)
    assert.match(guide, /名称未知.*truss change list/)
    assert.match(guide, /有歧义.*不自动改选或新建/)
    assert.match(guide, /已归档记录只供追溯/)
    assert.match(guide, /缺少依据时才/)
  }
  assert.match(skill('truss-plan'), /缺少依据时才用 `truss context --change <name> <关键词>`/)
  assert.equal(init(root).files[0].status, 'current')
  assert.equal(readFileSync(template, 'utf8'), 'plan.md: [proposal.md]\n')
  assert.equal(doctor(root).ok, true)
  assert.equal(readFileSync(file, 'utf8'), content)
})

test('首次接入写入编码规则和产品设计准则，受管标记不嵌套', t => {
  const root = workspace(t)
  init(root, { host: 'codex', skills: 'none' })
  const content = readFileSync(join(root, 'AGENTS.md'), 'utf8')
  assert.match(content, /编码规则 1 /)
  assert.match(content, /产品设计准则/)
  assert.equal(content.match(/<!-- truss:start -->/g).length, 1)
  assert.equal(content.match(/<!-- truss:end -->/g).length, 1)
})

test('已有无标记的完整正文时保留原文和换行，诊断为最新', t => {
  const root = workspace(t)
  const path = join(root, 'AGENTS.md')
  const original = '项目约定\r\n' + guideBody.replaceAll('\n', '\r\n')
  writeFileSync(path, original)
  const options = { host: 'codex', skills: 'none' }
  assert.deepEqual(init(root, options).files.find(file => file.path === path), { path, status: 'current' })
  assert.equal(readFileSync(path, 'utf8'), original)
  const result = doctor(root, options)
  assert.equal(result.ok, true)
  assert.deepEqual(result.files.find(file => file.path === path), { path, status: 'current' })
})

test('旧版入口替换为完整指引', t => {
  const root = workspace(t)
  const path = join(root, 'AGENTS.md')
  writeFileSync(path, '<!-- truss:start -->旧入口<!-- truss:end -->')
  init(root, { host: 'codex', skills: 'none' })
  assert.equal(readFileSync(path, 'utf8'), guideBlock)
})

test('主技能开头摘要与 AGENTS.md 的 Truss 指引块保持一致', () => {
  const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8')
  const match = agents.match(/(?:^|\n)# Truss\n([\s\S]*?)(?:\n<!-- truss:end -->|$)/)
  assert.ok(match)
  const blockBody = match[1].trim()
  const skill = readFileSync(new URL('../skills/truss/SKILL.md', import.meta.url), 'utf8')
  const preamble = skill.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n## ')[0].trim()
  assert.equal(preamble, blockBody)
})

test('按宿主识别已有指令，只刷新受管段，并保护损坏的标记', t => {
  const root = workspace(t)
  const file = join(root, 'CLAUDE.md')
  const before = '项目约定\r\n'
  const after = '\r\n用户补充'
  writeFileSync(file, before + '<!-- truss:start -->旧入口<!-- truss:end -->' + after)
  assert.deepEqual(init(root).hosts, ['claude'])
  const content = readFileSync(file, 'utf8')
  assert.ok(content.startsWith(before) && content.endsWith(after))
  assert.ok(content.includes('truss context'))
  assert.deepEqual(readdirSync(root).sort(), ['.claude', 'CLAUDE.md', 'truss'])
  const damaged = before + '<!-- truss:start -->旧入口<!-- truss:end --><!-- truss:start -->' + after
  writeFileSync(file, damaged)
  assert.throws(() => init(root, { host: 'all' }), /CLAUDE.md/)
  assert.deepEqual(readdirSync(root).sort(), ['.claude', 'CLAUDE.md', 'truss'])
  assert.equal(readFileSync(file, 'utf8'), damaged)
})

test('四个宿主按域和动作选装，按需加载单个专业方法', t => {
  const root = workspace(t)
  const options = { host: 'all', skills: 'product, id:api-data' }
  const ids = catalog.filter(entry => entry.domain === 'product' || entry.id === 'api-data').map(entry => entry.id)
  const first = init(root, options)
  assert.deepEqual(first.skills, ids)
  assert.equal(first.files.filter(file => dirname(file.path) === root && file.path.endsWith('.md')).length, 2)
  for (const dir of ['.agents', '.claude', '.pi', '.opencode']) {
    const folder = join(root, dir, 'skills')
    const expected = ['truss', ...catalog.filter(entry => entry.domain === 'product' || entry.id === 'api-data').map(entry => entry.dir)]
    assert.deepEqual(readdirSync(folder).sort(), expected.sort())
    const content = readFileSync(join(folder, 'truss-api-data', 'SKILL.md'), 'utf8')
    assert.match(content, /^---\nname: truss-api-data\n/)
    assert.ok(content.includes(catalog.find(entry => entry.id === 'api-data').description))
    assert.match(content, /幂等键作用域/)
    assert.match(readFileSync(join(folder, 'truss/references/publication.md'), 'utf8'), /归档与长期规范同步/)
  }
  assert.ok(init(root, options).files.every(file => file.status === 'current'))
  assert.equal(doctor(root, options).ok, true)
})

test('四宿主诊断并补齐架构技能引用的主技能资料，重装保护人工定制', t => {
  const root = workspace(t)
  const options = { host: 'all', skills: 'id:architecture' }
  init(root, options)
  const resource = 'references/artifact-scope.md'
  const original = readFileSync(join(import.meta.dirname, '../skills/truss', resource))
  const copies = ['.agents', '.claude', '.pi', '.opencode'].map(dir => join(root, dir, 'skills/truss-architecture', resource))
  for (const path of copies) rmSync(path)
  const missing = doctor(root, options)
  assert.equal(missing.ok, false)
  assert.deepEqual(missing.files.filter(file => file.status !== 'current'), copies.map(path => ({ path, status: 'missing' })))
  init(root)
  for (const path of copies) {
    assert.ok(lstatSync(path).isFile(), path)
    assert.ok(readFileSync(path).equals(original), path)
  }
  assert.equal(doctor(root, options).ok, true)

  for (const path of copies) writeFileSync(path, '项目定制')
  const customized = doctor(root, options)
  assert.equal(customized.ok, false)
  assert.deepEqual(customized.files.filter(file => file.status !== 'current'), copies.map(path => ({ path, status: 'conflict' })))
  assert.throws(() => init(root), /artifact-scope/)
  for (const path of copies) assert.equal(readFileSync(path, 'utf8'), '项目定制')
})

test('默认初始化首次分发全部技能，重跑只修复各宿主选装的内容', t => {
  const fresh = workspace(t)
  assert.deepEqual(init(fresh).skills, catalog.map(item => item.id))
  const root = workspace(t)
  init(root, { host: 'codex', skills: 'api-data' })
  init(root, { host: 'claude', skills: 'prd' })
  mkdirSync(join(root, '.pi'))
  rmSync(join(root, '.agents/skills/truss-api-data'), { recursive: true })
  assert.deepEqual(init(root).skills, ['api-data', 'prd'])
  assert.deepEqual(readdirSync(join(root, '.agents/skills')).sort(), ['truss', 'truss-api-data'])
  assert.deepEqual(readdirSync(join(root, '.claude/skills')).sort(), ['truss', 'truss-prd'])
  assert.deepEqual(readdirSync(join(root, '.pi')), [])
  assert.ok(init(root).files.every(file => file.status === 'current'))
})

test('刷新旧受管入口并保留同目录的用户资料', t => {
  const root = workspace(t)
  const options = { skills: 'api-data' }
  init(root, options)
  const dir = join(root, '.agents/skills/truss-api-data')
  const path = join(dir, 'SKILL.md')
  const original = readFileSync(path, 'utf8')
  const old = '旧方法\n'
  writeFileSync(path, `${old}<!-- truss:sha256 ${hash('sha256', old)} -->\n`)
  writeFileSync(join(dir, 'notes.md'), '个人补充')
  assert.ok(doctor(root).files.some(file => file.path === path && file.status === 'outdated'))
  assert.ok(init(root, options).files.some(file => file.path === path && file.status === 'updated'))
  assert.equal(readFileSync(path, 'utf8'), original)
  assert.equal(readFileSync(join(dir, 'notes.md'), 'utf8'), '个人补充')
})

test('技能冲突时整批停止，诊断与重试保留用户定制', t => {
  const root = workspace(t)
  const options = { skills: 'api-data' }
  const dir = join(root, '.agents/skills')
  const file = join(dir, 'truss-api-data/SKILL.md')
  init(root, options)
  appendFileSync(file, '用户定制')
  const content = readFileSync(file, 'utf8')
  assert.throws(() => init(root, { skills: 'prd,api-data' }), /truss-api-data/)
  assert.deepEqual(readdirSync(dir).sort(), ['truss', 'truss-api-data'])
  assert.ok(doctor(root).files.some(entry => entry.path === file && entry.status === 'conflict'))
  assert.equal(readFileSync(file, 'utf8'), content)
})

test('拒绝无效选择并区分同名领域和动作', t => {
  const root = workspace(t)
  assert.throws(() => init(root, { host: 'unknown' }), /unknown/)
  assert.throws(() => init(root, { skills: 'contracts,unknown' }), /unknown/)
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(init(root, { skills: 'contracts' }).skills, ['api-data', 'implspec'])
  assert.deepEqual(init(root, { skills: 'id:architecture' }).skills, ['architecture'])
  assert.ok(init(root, { skills: 'architecture' }).skills.includes('poc'))
})

test('选装后按各宿主给出缺失实施能力的准确续装参数', t => {
  const root = workspace(t)
  init(root, { host: 'all', skills: 'none' })
  init(root, { host: 'codex', skills: 'api-data' })
  init(root, { host: 'claude', skills: 'apply' })
  const { handoffs } = doctor(root, { host: 'all', skills: 'id:apply' })
  assert.equal(handoffs.some(item => item.host === 'claude'), false)
  assert.deepEqual(handoffs.find(item => item.host === 'codex').command,
    ['truss', 'init', '--host', 'codex', '--skills', 'id:apply', '--root', root])
})

test('全局初始化与诊断使用独立的宿主目录', t => {
  const root = workspace(t)
  const userDir = workspace(t)
  activeHome = userDir
  const options = { global: true, host: 'all', skills: 'id:api-data' }
  init(root, options)
  for (const dir of ['.agents', '.claude', '.pi/agent', '.config/opencode']) {
    assert.deepEqual(readdirSync(join(userDir, dir, 'skills')).sort(), ['truss', 'truss-api-data'])
  }
  assert.equal(doctor(root, options).ok, true)
  assert.deepEqual(readdirSync(root), [])
})

test('默认诊断和刷新覆盖项目内所有已受管指引', t => {
  const root = workspace(t)
  init(root, { host: 'all', skills: 'none' })
  const file = join(root, 'CLAUDE.md')
  writeFileSync(file, '项目约定\n<!-- truss:start -->旧入口<!-- truss:end -->')
  assert.equal(doctor(root).ok, false)
  init(root)
  assert.match(readFileSync(file, 'utf8'), /^项目约定[\s\S]*truss context/)
  assert.equal(doctor(root, { host: 'all' }).ok, true)
})

test('首次初始化可创建指引别名指向的项目内或项目外目标', t => {
  const root = workspace(t)
  const alias = join(root, 'AGENTS.md')
  symlinkSync('CLAUDE.md', alias)
  assert.equal(init(root, { host: 'all' }).files.filter(file => dirname(file.path) === root && file.path.endsWith('.md')).length, 1)
  assert.ok(lstatSync(alias).isSymbolicLink())
  assert.equal(doctor(root).ok, true)
  const other = workspace(t)
  symlinkSync(join(root, 'missing.md'), join(other, 'AGENTS.md'))
  init(other, { host: 'all' })
  assert.ok(lstatSync(join(other, 'AGENTS.md')).isSymbolicLink())
  assert.match(readFileSync(join(root, 'missing.md'), 'utf8'), /truss:start/)
  assert.equal(doctor(other, { host: 'all' }).ok, true)
})

test('跨两层指引别名创建目标，循环引用返回 LINK', t => {
  const root = workspace(t)
  symlinkSync('guide.md', join(root, 'AGENTS.md'))
  symlinkSync('CLAUDE.md', join(root, 'guide.md'))
  init(root)
  assert.match(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), /truss context/)
  const cycle = workspace(t)
  symlinkSync('guide.md', join(cycle, 'AGENTS.md'))
  symlinkSync('AGENTS.md', join(cycle, 'guide.md'))
  assert.throws(() => init(cycle), { code: 'LINK' })
})

test('项目缺失指引时 --link 创建指引源文件软链且重跑幂等不改源码', t => {
  const sourceBefore = readFileSync(guideSourcePath)
  for (const [host, guide] of [['codex', 'AGENTS.md'], ['claude', 'CLAUDE.md']]) {
    const root = workspace(t)
    const file = join(root, guide)
    const options = { host, skills: 'api-data' }
    const first = init(root, { ...options, link: true })
    assert.ok(lstatSync(file).isSymbolicLink(), guide)
    assert.equal(readlinkSync(file), guideSourcePath)
    assert.deepEqual(first.files.find(item => item.path === file), { path: file, status: 'created' })

    for (const rerun of [options, { ...options, link: true }, { skills: 'api-data' }]) {
      const result = init(root, rerun)
      assert.ok(result.files.every(item => item.status === 'current'), JSON.stringify(result.files.filter(item => item.status !== 'current')))
    }
    for (const opts of [options, { skills: 'api-data' }]) {
      const report = doctor(root, opts)
      assert.equal(report.ok, true)
      assert.ok(report.files.every(item => item.status === 'current'))
    }
    assert.equal(readlinkSync(file), guideSourcePath)
    assert.deepEqual(readFileSync(guideSourcePath), sourceBefore)
  }
})

test('项目已有普通指引时 --link 保持注入且不替换为软链', t => {
  const root = workspace(t)
  const file = join(root, 'AGENTS.md')
  writeFileSync(file, '项目约定\n')
  const options = { host: 'codex', skills: 'api-data' }
  init(root, { ...options, link: true })
  assert.equal(lstatSync(file).isSymbolicLink(), false)
  assert.equal(lstatSync(file).isFile(), true)
  assert.equal(readFileSync(file, 'utf8'), '项目约定\n' + guideBlock + '\n')
  assert.equal(doctor(root, options).ok, true)
})

test('悬空指引软链别名在 --link 下保留别名并向目标注入', t => {
  for (const host of ['all', ['claude', 'codex']]) {
    const root = workspace(t)
    const alias = join(root, 'AGENTS.md')
    const target = join(root, 'CLAUDE.md')
    symlinkSync('CLAUDE.md', alias)
    const options = { host, skills: 'none' }
    init(root, { ...options, link: true })
    assert.ok(lstatSync(alias).isSymbolicLink())
    assert.equal(readlinkSync(alias), 'CLAUDE.md')
    assert.equal(lstatSync(target).isSymbolicLink(), false)
    assert.equal(readFileSync(target, 'utf8'), guideBlock + '\n')
    assert.equal(doctor(root, options).ok, true)
  }
})

test('--host all --link 在双指引均缺失时各自创建软链', t => {
  const root = workspace(t)
  const options = { host: 'all', skills: 'api-data' }
  init(root, { ...options, link: true })
  for (const guide of ['AGENTS.md', 'CLAUDE.md']) {
    const file = join(root, guide)
    assert.ok(lstatSync(file).isSymbolicLink(), guide)
    assert.equal(readlinkSync(file), guideSourcePath)
  }
  assert.equal(doctor(root, options).ok, true)
  assert.equal(doctor(root, { skills: 'api-data' }).ok, true)
  const rerun = init(root, options)
  assert.ok(rerun.files.every(item => item.status === 'current'))
  for (const guide of ['AGENTS.md', 'CLAUDE.md']) {
    assert.equal(readlinkSync(join(root, guide)), guideSourcePath)
  }
})

test('--host all --link 在一指引已存在一缺失时分别注入与建链', t => {
  for (const existing of ['AGENTS.md', 'CLAUDE.md']) {
    const missing = existing === 'AGENTS.md' ? 'CLAUDE.md' : 'AGENTS.md'
    const root = workspace(t)
    const existingFile = join(root, existing)
    const missingFile = join(root, missing)
    writeFileSync(existingFile, '已有约定')
    const options = { host: 'all', skills: 'none' }
    init(root, { ...options, link: true })
    assert.equal(lstatSync(existingFile).isSymbolicLink(), false)
    assert.equal(readFileSync(existingFile, 'utf8'), '已有约定\n' + guideBlock + '\n')
    assert.ok(lstatSync(missingFile).isSymbolicLink())
    assert.equal(readlinkSync(missingFile), guideSourcePath)
    assert.equal(doctor(root, options).ok, true)
  }
})

test('--link --skills none 在指引缺失时仍创建软链', t => {
  const root = workspace(t)
  const file = join(root, 'CLAUDE.md')
  const result = init(root, { host: 'claude', link: true, skills: 'none' })
  assert.deepEqual(result.skills, [])
  assert.equal(existsSync(join(root, '.claude')), false)
  assert.equal(existsSync(join(root, 'AGENTS.md')), false)
  assert.ok(lstatSync(file).isSymbolicLink())
  assert.equal(readlinkSync(file), guideSourcePath)
  assert.equal(doctor(root, { host: 'claude', skills: 'none' }).ok, true)
})

test('未传 --link 时缺失指引仍新建普通文件并注入完整指引', t => {
  const root = workspace(t)
  const file = join(root, 'AGENTS.md')
  const options = { host: 'codex', skills: 'api-data' }
  init(root, options)
  assert.equal(lstatSync(file).isSymbolicLink(), false)
  assert.equal(lstatSync(file).isFile(), true)
  assert.equal(readFileSync(file, 'utf8'), guideBlock + '\n')
  assert.equal(doctor(root, options).ok, true)
})

test('移除自管技能后只核对用户选装的动作', t => {
  const root = workspace(t)
  const dir = join(root, '.agents/skills')
  const target = join(root, 'dotfiles')
  mkdirSync(dir, { recursive: true })
  mkdirSync(target)
  writeFileSync(join(target, 'SKILL.md'), '自管 PRD')
  const link = join(dir, 'truss-prd')
  symlinkSync(target, link)
  activeHome = root
  const options = { global: true, host: 'codex' }
  init(root, { ...options, skills: 'api-data' })
  assert.deepEqual(doctor(root, options).skills, ['api-data'])
  rmSync(link)
  assert.equal(doctor(root, options).ok, true)
})

test('全局初始化可通过宿主父目录软链首次创建技能目录', t => {
  const userDir = workspace(t)
  const dotfiles = workspace(t)
  activeHome = userDir
  symlinkSync(dotfiles, join(userDir, '.claude'))
  const options = { global: true, host: 'claude' }
  init(userDir, { ...options, skills: 'api-data' })
  assert.deepEqual(readdirSync(join(dotfiles, 'skills')).sort(), ['truss', 'truss-api-data'])
  assert.equal(doctor(userDir, options).ok, true)
})

test('仅主技能链接到框架内错误或缺失目录时仍报告冲突', t => {
  for (const dir of ['truss-prd', 'missing']) {
    const root = workspace(t)
    init(root, { skills: 'none' })
    const path = join(root, '.agents/skills/truss')
    mkdirSync(dirname(path), { recursive: true })
    symlinkSync(join(skillsRoot, dir), path)
    const report = doctor(root)
    assert.equal(report.ok, false)
    assert.ok(report.files.some(file => file.path === path && file.status === 'conflict'))
    assert.throws(() => init(root), /入口冲突/)
  }
})

test('主技能链接到用户 dotfiles 时默认保留自管入口', t => {
  activeHome = workspace(t)
  const base = join(activeHome, '.agents/skills')
  const target = join(activeHome, 'dotfiles/truss')
  mkdirSync(base, { recursive: true })
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'SKILL.md'), '自管主技能')
  symlinkSync(target, join(base, 'truss'))
  const options = { host: 'codex', global: true }
  const report = doctor(activeHome, options)
  assert.equal(report.ok, true)
  assert.ok(report.files.some(file => file.status === 'external'))
  init(activeHome, options)
  assert.equal(readlinkSync(join(base, 'truss')), target)
  assert.equal(readFileSync(join(target, 'SKILL.md'), 'utf8'), '自管主技能')
  assert.throws(() => init(activeHome, { ...options, link: true }), /入口冲突/)
})

test('按单个技能链接的 dotfiles 保持软链和用户内容', t => {
  const userDir = workspace(t)
  activeHome = userDir
  const dir = join(userDir, '.agents/skills')
  const linked = join(dir, 'truss-api-data')
  const target = join(userDir, 'dotfiles/api-data')
  mkdirSync(dir, { recursive: true })
  mkdirSync(target, { recursive: true })
  symlinkSync(target, linked)
  const options = { global: true, host: 'codex' }
  init(userDir, { ...options, skills: 'api-data' })
  assert.equal(doctor(userDir, options).ok, true)
  const file = join(target, 'SKILL.md')
  writeFileSync(file, '自管技能')
  assert.ok(doctor(userDir, options).files.some(item => item.status === 'external'))
  init(userDir, options)
  assert.equal(readFileSync(file, 'utf8'), '自管技能')
  assert.ok(lstatSync(linked).isSymbolicLink())
})

test('指引别名只更新一次，允许项目外软链目标且保留软链接', t => {
  const root = workspace(t)
  const file = join(root, 'CLAUDE.md')
  writeFileSync(file, '用户约定')
  symlinkSync('CLAUDE.md', join(root, 'AGENTS.md'))
  assert.equal(init(root, { host: 'all' }).files.filter(file => dirname(file.path) === root && file.path.endsWith('.md')).length, 1)
  assert.equal(doctor(root, { host: 'all' }).ok, true)
  assert.ok(lstatSync(join(root, 'AGENTS.md')).isSymbolicLink())
  const outside = workspace(t)
  symlinkSync(file, join(outside, 'AGENTS.md'))
  symlinkSync(file, join(outside, 'CLAUDE.md'))
  init(outside, { host: 'all' })
  assert.equal(readFileSync(file, 'utf8').match(/<!-- truss:start -->/g).length, 1)
  assert.ok(lstatSync(join(outside, 'AGENTS.md')).isSymbolicLink())
  assert.ok(lstatSync(join(outside, 'CLAUDE.md')).isSymbolicLink())
  assert.equal(doctor(outside, { host: 'all' }).ok, true)
})

test('诊断报告运行环境，缺少可选工具不影响接入结果', t => {
  const root = workspace(t)
  init(root, { skills: 'api-data' })
  const result = doctor(root)
  assert.equal(result.ok, true)
  const ids = result.environment.map(check => check.id)
  assert.deepEqual(ids, ['node', 'browser', 'uv'])
  assert.equal(result.environment.find(check => check.id === 'node').required, true)
  for (const check of result.environment.filter(item => !item.ok)) {
    assert.equal(check.required, false)
    assert.ok(check.fix)
  }
  const file = join(root, 'truss')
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
  activeHome = homeDir
  mkdirSync(join(homeDir, '.agents'))
  mkdirSync(join(homeDir, 'dotfiles'))
  symlinkSync('../dotfiles', join(homeDir, '.agents/skills'))
  const options = { global: true, host: 'codex' }
  assert.equal(doctor(root, options).ok, false)
  init(root, { ...options, skills: 'api-data' })
  assert.equal(doctor(root, options).ok, true)
  assert.deepEqual(doctor(root, options).skills, ['api-data'])
  init(root, options)
  assert.equal(readdirSync(join(homeDir, 'dotfiles')).length, 2)
  const skipped = init(root)
  assert.deepEqual(skipped.skippedGlobalSkills, ['codex'])
  assert.equal(existsSync(join(root, '.agents')), false)
  init(root, { skills: 'api-data' })
  writeFileSync(join(root, 'AGENTS.md'), '用户\n<!-- truss:start -->旧指引<!-- truss:end -->')
  init(root)
  assert.equal(doctor(root).ok, true)
  assert.equal(readdirSync(join(root, '.agents/skills')).length, 2)
  rmSync(join(root, '.agents/skills/truss-api-data/SKILL.md'))
  assert.equal(doctor(root).ok, false)
  assert.match(readFileSync(join(root, 'AGENTS.md'), 'utf8'), /^用户\n.*[\s\S]*truss context/)
})

test('全局已有技能时显式 --link 安装项目软链，none 仍跳过', t => {
  activeHome = workspace(t)
  const root = workspace(t)
  const options = { host: 'codex', link: true }
  init(root, { global: true, host: 'codex', skills: 'prd' })
  init(root, { ...options, skills: 'none' })
  assert.equal(existsSync(join(root, '.agents/skills')), false)
  const result = init(root, options)
  assert.equal(result.skippedGlobalSkills, undefined)
  assert.equal(result.skills.length, catalog.length)
  for (const name of ['truss', 'truss-prd']) {
    assert.equal(readlinkSync(join(root, '.agents/skills', name)), join(skillsRoot, name))
  }
})

test('全局已装技能时项目级 init 默认跳过本地复制，支持显式覆盖与 none 跳过', t => {
  const homeDir = workspace(t)
  const root = workspace(t)
  activeHome = homeDir
  mkdirSync(join(homeDir, '.git'))
  mkdirSync(join(root, '.git'))
  init(root, { global: true, host: 'claude', skills: 'api-data' })
  assert.equal(existsSync(join(homeDir, '.gitignore')), false)
  assert.equal(shouldPromptSkills(root, { host: 'claude' }), true)
  const first = init(root, { host: 'claude' })
  assert.deepEqual(first.skippedGlobalSkills, ['claude'])
  assert.equal(existsSync(join(root, '.gitignore')), false)
  assert.deepEqual(first.skills, [])
  assert.equal(existsSync(join(root, '.claude')), false)
  assert.equal(existsSync(join(root, 'CLAUDE.md')), true)
  assert.equal(doctor(root, { host: 'claude', skills: 'id:api-data' }).handoffs.length, 0)
  assert.equal(doctor(root, { host: 'claude', skills: 'id:prd' }).handoffs.length, 1)

  const forced = init(root, { host: 'claude', skills: 'all' })
  assert.equal(forced.skills.length, catalog.length)
  assert.equal(existsSync(join(root, '.claude/skills/truss/SKILL.md')), true)

  const bare = workspace(t)
  const noneResult = init(bare, { host: 'codex', skills: 'none' })
  assert.deepEqual(noneResult.skills, [])
  assert.deepEqual(readdirSync(bare).sort(), ['AGENTS.md', 'truss'])
  assert.throws(() => init(bare, { global: true, host: 'codex', skills: 'none' }), { code: 'SKILL' })
})

test('项目初始化后删除预设模板，重跑 init 补装或刷新技能时不恢复被删预设', t => {
  const root = workspace(t)
  init(root, { host: 'codex', skills: 'api-data' })
  const preset = join(root, 'truss/schemas/bugfix.yaml')
  assert.equal(existsSync(preset), true)
  rmSync(preset)
  init(root, { host: 'codex', skills: 'prd' })
  assert.equal(existsSync(preset), false)
  init(root)
  assert.equal(existsSync(preset), false)
})

test('TTY 平铺技能列表支持默认全选、逐项取消、全部取消返回 none 与取消中止', async t => {
  const root = workspace(t)
  assert.equal(shouldPromptSkills(root), true)
  assert.equal(shouldPromptSkills(root, { skills: 'api-data' }), false)
  assert.equal(shouldPromptSkills(join(import.meta.dirname, '..')), false)

  const runPicker = (keys, options = {}) => {
    const input = new PassThrough()
    const output = new PassThrough()
    const promise = promptSkills({ root, ...options, input, output })
    keys.forEach((key, index) => setTimeout(() => input.write(key), 20 * (index + 1)))
    return promise
  }

  const allPicked = await runPicker(['\r'])
  assert.equal(allPicked, catalog.map(item => 'id:' + item.id).join(','))

  const partial = await runPicker([' ', '\r'])
  const expectedPartial = catalog.slice(1).map(item => 'id:' + item.id).join(',')
  assert.equal(partial, expectedPartial)

  const deselectAllKeys = [' ', ...catalog.slice(1).flatMap(() => ['\x1b[B', ' ']), '\r']
  assert.equal(await runPicker(deselectAllKeys), 'none')

  // 按 Ctrl+C 取消时抛出 CANCELLED
  await assert.rejects(() => runPicker(['\x03']), { code: 'CANCELLED' })

  init(root, { skills: 'api-data' })
  assert.equal(shouldPromptSkills(root), true)
  assert.equal(await runPicker(['\r']), 'id:api-data')
  assert.equal(await runPicker(['\x1b[B', ' ', '\r']), 'id:api-data,id:' + catalog[1].id)

  activeHome = workspace(t)
  init(root, { global: true, host: 'claude', skills: 'prd' })
  assert.equal(await runPicker(['\r'], { global: true, host: 'claude' }), 'id:prd')
  assert.equal(await runPicker(['\r'], { host: 'claude' }), 'none')
  assert.equal(await runPicker(['\r'], { host: 'codex' }), 'id:api-data')
  init(root, { host: 'pi', link: true, skills: 'prd' })
  assert.equal(await runPicker(['\r'], { host: 'pi' }), 'id:prd')
})

test('CLI 暴露合并后的 init 入口并移除 install 命令', t => {
  const root = workspace(t)
  const bin = join(import.meta.dirname, '../bin/truss.mjs')
  const run = args => spawnSync(process.execPath, [bin, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, HOME: emptyHome },
  })
  const help = JSON.parse(run(['--help']).stdout)
  assert.equal(help.commands.includes('init'), true)
  assert.match(help.init, /--link/)
  for (const command of ['doctor', 'check', 'context', 'change', 'impact', 'tool']) {
    const invalid = run([command, '--link'])
    assert.equal(invalid.status, 1)
    assert.equal(JSON.parse(invalid.stdout).errors[0].code, 'ARGUMENT')
  }
  assert.equal(help.commands.includes('install'), false)
  assert.equal(JSON.parse(run(['tool', 'plan', '--link']).stdout).errors[0].code, 'ARGUMENT')
  const forwarded = run(['tool', 'plan', 'check-plan', '--', '--link'])
  assert.equal(JSON.parse(forwarded.stdout).change, '--link')

  const removed = run(['install'])
  assert.equal(removed.status, 1)
  assert.equal(JSON.parse(removed.stdout).errors[0].code, 'COMMAND')

  const created = run(['init', '--host', 'codex', '--skills', 'api-data'])
  assert.equal(created.status, 0, created.stdout + created.stderr)
  const parsed = JSON.parse(created.stdout)
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.skills, ['api-data'])
  assert.equal(parsed.schema, 'auto')
  assert.equal(existsSync(join(root, '.agents/skills/truss-api-data/SKILL.md')), true)
})
