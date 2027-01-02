import assert from 'node:assert/strict'
import fs, { globSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os, { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import test from 'node:test'
import frontMatter from 'front-matter'
import MarkdownIt from 'markdown-it'
import { pathToFileURL } from 'node:url'

const repo = resolve(import.meta.dirname, '..')
const root = fs.realpathSync(process.env.TRUSS_TEST_PACKAGE ?? repo)
const { artifactRegistry, assets, catalog, describe, installedSkills, runTool } = await import(pathToFileURL(join(root, 'lib/skills.mjs')))
const { init, doctor, projectSkillLocations } = await import(pathToFileURL(join(root, 'lib/hosts.mjs')))
const markdown = new MarkdownIt()
const emptyHome = mkdtempSync(join(tmpdir(), 'truss-skills-home-'))
const originalHomedir = os.homedir
test.before(() => { os.homedir = () => emptyHome })
test.after(() => {
  os.homedir = originalHomedir
  rmSync(emptyHome, { recursive: true, force: true })
})

test('索引、规则引用和参考资料由各自目录直接分发', () => {
  const index = 'skills/truss-prd/.truss-files.json'
  assert.deepEqual(JSON.parse(readFileSync(join(root, index), 'utf8')), JSON.parse(readFileSync(join(repo, index), 'utf8')))
  for (const file of ['lib/spec-index.mjs', 'skills/truss-implspec/scripts/lib/rule-refs.mjs',
    'skills/truss-architecture/references/adr.md', 'skills/truss/references/artifact-scope.md']) {
    const path = join(root, file)
    assert.ok(lstatSync(path).isFile(), file)
    assert.ok(readFileSync(path).equals(readFileSync(join(repo, file))), file)
  }
})

if (process.env.TRUSS_TEST_PACKAGE) {
  test('独立安装完整分发主技能和专业技能资料', async () => {
    const source = await import('../lib/skills.mjs')
    assert.deepEqual(catalog, source.catalog)
    assert.deepEqual(describe('main'), source.describe('main'))
    for (const { id } of catalog) assert.deepEqual(describe(id), source.describe(id), id)
  })

  test('独立安装保留主技能和专业技能的工具、查看器、规则和内部模块', () => {
    for (const name of ['truss', ...catalog.map(item => item.dir)]) {
      const dir = join('skills', name, 'scripts')
      const files = globSync(['*.mjs', '*-rules.json', 'lib/*.mjs', 'viewer/**/*'], {
        cwd: join(repo, dir), exclude: ['*.test.mjs'], withFileTypes: true,
      })
      for (const file of files.filter(item => item.isFile())) {
        const source = join(file.parentPath, file.name)
        assert.ok(readFileSync(join(root, relative(repo, source))).equals(readFileSync(source)), source)
      }
    }
  })
}

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'truss-native-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('多宿主链接的声明每次发现只读一次，下一次能看到新条件', t => {
  const dir = workspace(t)
  const team = join(dir, 'team')
  mkdirSync(team)
  for (const { folder } of projectSkillLocations) {
    mkdirSync(join(dir, folder), { recursive: true })
    symlinkSync(team, join(dir, folder, 'team'), 'dir')
  }
  const read = t.mock.method(fs, 'readFileSync')
  const reads = () => read.mock.calls.filter(call => basename(call.arguments[0]) === 'SKILL.md').length
  syncBuiltinESMExports()
  t.after(() => { read.mock.restore(); syncBuiltinESMExports() })
  for (const when of ['退款', '重试']) {
    writeFileSync(join(team, 'SKILL.md'), '---\nname: team\nmetadata: {attach: {stages: [planning], when: ' + when + '}}\n---\n核实')
    read.mock.resetCalls()
    const { skills, errors } = installedSkills(dir, projectSkillLocations, 'planning')
    assert.deepEqual(errors, [])
    assert.equal(skills.get('team').when, when)
    assert.equal(skills.get('team').host, projectSkillLocations[0].host)
    assert.equal(reads(), 1)
  }
  writeFileSync(join(team, 'SKILL.md'), '---\nname: team\nmetadata: [\n---\n核实')
  read.mock.resetCalls()
  const { errors } = installedSkills(dir, projectSkillLocations, 'planning')
  assert.deepEqual(errors.map(item => item.source), projectSkillLocations.map(item => item.folder + '/team/SKILL.md'))
  assert.equal(reads(), 1)
})

test('按技能描述区分单点设计、完整交付与两类审查', () => {
  assert.equal(catalog.length, 16)
  assert.equal(new Set(catalog.map(item => item.domain)).size, 7)
  for (const [id, term] of Object.entries({ 'api-data': 'OpenAPI', grilling: '追问', poc: '技术可行性',
    plan: 'plan.md', apply: '实施开发计划', review: '独立复核', qa: '浏览器 QA' })) {
    assert.deepEqual(catalog.filter(item => item.description.includes(term)).map(item => item.id), [id])
  }
})

test('声明 metadata.domain 的目录注册为专业技能，仓库自用技能不进 catalog', () => {
  assert.deepEqual(catalog.filter(item => item.domain === 'quality').map(item => item.dir).sort(),
    ['faster-100x', 'halve-codebase', 'mistake-to-guard'])
  assert.equal(catalog.find(item => item.id === 'api-data').dir, 'truss-api-data')
  assert.ok(!catalog.some(item => ['project-context', 'framework-evolve'].includes(item.dir)))
})

test('内置产物类型各有一个主责技能，同一技能可按单元类型复用输出路径', () => {
  const registry = artifactRegistry(root, [])
  for (const [type, owner] of Object.entries(registry)) assert.ok(!Array.isArray(owner), type)
  for (const type of ['module-spec', 'service-spec', 'view-spec']) {
    assert.equal(registry[type].skill, 'truss-implspec')
  }
  assert.equal(registry.plan.skill, 'truss-plan')
})

test('独立交付所需资料由本技能提供，模板和实验运行器随单项选装交付', t => {
  for (const id of ['architecture', 'implspec', 'plan', 'apply', 'poc', 'faster-100x', 'review', 'halve-codebase']) {
    const { dir, artifacts } = describe(id)
    const target = workspace(t)
    init(target, { host: 'codex', skills: 'id:' + id })
    const standalone = join(workspace(t), dir)
    fs.renameSync(join(target, hosts.codex, 'skills', dir), standalone)
    const entry = frontMatter(readFileSync(join(standalone, 'SKILL.md'), 'utf8'))
    const source = frontMatter(readFileSync(join(repo, 'skills', dir, 'SKILL.md'), 'utf8'))
    assert.deepEqual(entry.attributes, source.attributes, dir)
    assert.ok(entry.body.trimStart().startsWith(source.body.trim()), dir)
    for (const [file, source] of assets(id)) {
      assert.equal(source, join(root, 'skills', dir, file))
      assertAssetCopy(join(standalone, file), dir, file)
    }
    for (const { template } of Object.values(artifacts)) {
      if (template) assert.ok(lstatSync(join(standalone, template)).isFile())
    }
    if (id === 'poc') {
      const runner = join(standalone, 'assets/poc-runner')
      assert.match(readFileSync(join(runner, 'runner.py'), 'utf8'), /^# dependencies = \[.+\]/m)
      assert.ok(lstatSync(join(runner, 'index.html')).isFile())
    }
  }
})

test('源码仓知识检索可独立携带配置读取器和运行依赖', () => {
  const dir = join(repo, 'skills/project-context')
  for (const file of ['scripts/lib/skill-config.ts', 'agents/context-searcher.md', 'references/config/first-time-setup.md']) {
    assert.ok(lstatSync(join(dir, file)).isFile(), file)
  }
  assert.match(readFileSync(join(dir, 'scripts/search.py'), 'utf8'), /^# dependencies = \[/m)
  assert.doesNotMatch(readFileSync(join(dir, 'SKILL.md'), 'utf8'), /<truss-[\w-]+ 目录>/)
})

test('内置技能的公开工具与 scripts 直属入口逐一对应', () => {
  for (const id of ['main', ...catalog.map(item => item.id)]) {
    const { file, tools } = describe(id)
    const scripts = globSync('scripts/*.mjs', {
      cwd: join(root, 'skills', dirname(file)), exclude: ['scripts/*.test.mjs'],
    })
    assert.deepEqual(tools.toSorted(), scripts.map(path => basename(path, '.mjs')).sort(), id)
  }
  assert.ok(describe('main').tools.includes('check-specs'))
  assert.ok(describe('plan').tools.includes('check-plan'))
})

test('技能工具拒绝执行测试、内部模块和维护脚本', () => {
  for (const [id, name] of [['main', 'check-specs.test'], ['design', 'lib/pencil-overview'], ['main', 'sync-skills']]) {
    assert.throws(() => runTool(id, name, []), { code: 'TOOL' }, id + ' ' + name)
  }
})

test('工程模式索引与文件逐一对应，跨分类保持 ID 唯一', () => {
  const { method, assets } = describe('engineering')
  const tokens = markdown.parse(method, {})
  const paths = new Map()
  for (const [i, token] of tokens.entries()) {
    if (token.type !== 'tr_open' || tokens[i + 1].type !== 'td_open') continue
    const id = tokens[i + 2].children.find(child => child.type === 'code_inline')?.content
    const end = tokens.findIndex((item, index) => index > i && item.type === 'tr_close')
    const links = tokens.slice(i, end).flatMap(cell => cell.children ?? []).filter(child => child.type === 'link_open')
    assert.equal(links.length, 1, id)
    const path = links[0].attrGet('href')
    assert.equal(id, basename(path, '.md'), path)
    assert.ok(!paths.has(id), id)
    paths.set(id, path)
  }
  assert.deepEqual([...paths.values()].sort(), assets.filter(path => path.startsWith('patterns/')).sort())
})

function assertAssetCopy(path, owner, resource) {
  assert.ok(lstatSync(path).isFile(), path)
  assert.ok(readFileSync(path).equals(readFileSync(join(repo, 'skills', owner, resource))), path)
}

const hosts = { codex: '.agents', claude: '.claude', pi: '.pi', opencode: '.opencode' }
test('按质量领域选装只交付三个专项，复制与链接都能读取阶段声明', t => {
  for (const link of [false, true]) {
    const dir = workspace(t)
    init(dir, { host: 'all', skills: 'quality', link })
    for (const folder of Object.values(hosts)) {
      const base = join(dir, folder, 'skills')
      assert.deepEqual(readdirSync(base).sort(), ['faster-100x', 'halve-codebase', 'mistake-to-guard', 'truss'])
      for (const [name, stages] of Object.entries({
        'faster-100x': ['planning', 'implementing'],
        'halve-codebase': ['planning', 'verifying'],
        'mistake-to-guard': ['verifying', 'publishable'],
      })) {
        const { attributes } = frontMatter(readFileSync(join(base, name, 'SKILL.md'), 'utf8'))
        assert.deepEqual(attributes.metadata.attach, describe(name).attach)
        assert.deepEqual(attributes.metadata.attach.stages, stages)
        assert.ok(attributes.metadata.attach.when.trim())
      }
    }
  }
})

test('单独选装需求技能后，两个入口都能直接读取主技能维护的项目取舍依据', t => {
  const dir = workspace(t)
  init(dir, { host: 'codex', skills: 'id:prd' })
  const resource = 'references/project-decisions.md'
  for (const name of ['truss', 'truss-prd']) {
    const base = join(dir, hosts.codex, 'skills', name)
    const { body } = frontMatter(readFileSync(join(base, 'SKILL.md'), 'utf8'))
    const links = markdown.parse(body, {}).flatMap(token => token.children ?? [])
    assert.ok(links.some(link => link.type === 'link_open' && link.attrGet('href') === resource), name)
    assertAssetCopy(join(base, resource), 'truss', resource)
  }
})

for (const [host, folder] of Object.entries(hosts)) {
  test(host + ' 单项选装时交付主技能资料，项目指引可单独使用', t => {
    const dir = workspace(t)
    const guide = init(dir, { host, skills: 'api-data' }).files[0].path
    assert.doesNotMatch(readFileSync(guide, 'utf8'), /\]\((?:\.\/)?references\//)
    const main = join(dir, folder, 'skills/truss')
    for (const file of ['SKILL.md', ...describe('main').assets]) {
      const path = join(main, file)
      if (file !== 'SKILL.md') assertAssetCopy(path, 'truss', file)
      for (const token of markdown.parse(readFileSync(path, 'utf8'), {})) {
        for (const link of token.children ?? []) {
          if (link.type === 'link_open') assert.ok(existsSync(join(dirname(path), link.attrGet('href'))), file)
        }
      }
    }
  })

  test(host + ' 按链接复制项目取舍依据，专业技能同路径资料优先', t => {
    const dir = workspace(t)
    init(dir, { host, skills: 'id:architecture,id:prd' })
    const base = join(dir, folder, 'skills')
    const architecture = join(base, 'truss-architecture')
    assertAssetCopy(join(base, 'truss-prd/references/project-decisions.md'), 'truss', 'references/project-decisions.md')
    assertAssetCopy(join(architecture, 'references/adr.md'), 'truss-architecture', 'references/adr.md')
    assert.equal(existsSync(join(architecture, 'references/publication.md')), false)
    assertAssetCopy(join(base, 'truss-prd/references/evolution.md'), 'truss-prd', 'references/evolution.md')
  })

  for (const { id, file, dir: name } of catalog) {
    test(host + ' 单独选装 ' + id + ' 可直接读取方法与全部相对引用', t => {
      const dir = workspace(t)
      init(dir, { host, skills: 'id:' + id })
      const base = join(dir, folder, 'skills')
      assert.deepEqual(readdirSync(base).sort(), ['truss', name].sort())
      const { attributes, body } = frontMatter(readFileSync(join(base, file), 'utf8'))
      const method = describe(id)
      assert.deepEqual(attributes.metadata.artifacts ?? {}, method.artifacts)
      assert.ok(body.includes(method.method))
      assert.match(body, /^\s*# /)
      for (const resource of ['SKILL.md', ...method.assets]) {
        const source = join(base, name, resource)
        if (resource !== 'SKILL.md') {
          const own = lstatSync(join(repo, 'skills', name, resource), { throwIfNoEntry: false })
          assertAssetCopy(source, own?.isFile() ? name : 'truss', resource)
        }
        if (!resource.endsWith('.md')) continue
        const tokens = markdown.parse(readFileSync(source, 'utf8'), {})
        for (const link of tokens.flatMap(token => token.children ?? [])) {
          if (link.type !== 'link_open') continue
          const target = link.attrGet('href').split('#')[0]
          if (!target || URL.canParse(target)) continue
          assert.ok(existsSync(join(dirname(source), target)), resource + ' → ' + target)
        }
      }
      assert.deepEqual(init(dir, { host }).skills, [id])
      assert.ok(doctor(dir, { host }).ok)
    })
  }
}

test('自管模板阻止整批更新，恢复后补齐缺失的资料', t => {
  const dir = workspace(t)
  init(dir, { skills: 'api-data' })
  const base = join(dir, '.agents/skills/truss-api-data')
  const template = join(base, 'templates/api-ipc.md')
  const reference = join(base, 'references/restful-api-guide.md')
  const original = readFileSync(template)
  writeFileSync(template, '用户内容')
  rmSync(reference)
  assert.throws(() => init(dir), /api-ipc/)
  assert.equal(readFileSync(template, 'utf8'), '用户内容')
  assert.equal(existsSync(reference), false)
  assert.equal(doctor(dir).ok, false)
  writeFileSync(template, original)
  init(dir)
  assert.equal(doctor(dir).ok, true)
})
