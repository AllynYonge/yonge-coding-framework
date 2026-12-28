import assert from 'node:assert/strict'
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import test from 'node:test'
import frontMatter from 'front-matter'
import MarkdownIt from 'markdown-it'
import { pathToFileURL } from 'node:url'

const root = resolve(process.env.PMCODER_TEST_PACKAGE ?? join(import.meta.dirname, '..'))
const { catalog, describe } = await import(pathToFileURL(join(root, 'lib/skills.mjs')))
const { init, install, doctor } = await import(pathToFileURL(join(root, 'lib/hosts.mjs')))
const markdown = new MarkdownIt()

if (process.env.PMCODER_TEST_PACKAGE) {
  test('独立安装完整分发主技能和专业技能资料', async () => {
    const source = await import('../lib/skills.mjs')
    assert.deepEqual(catalog, source.catalog)
    assert.deepEqual(describe('main'), source.describe('main'))
    for (const { id } of catalog) assert.deepEqual(describe(id), source.describe(id), id)
  })

  test('独立安装保留技能工具及其查看器、规则和共享模块', () => {
    const repo = resolve(import.meta.dirname, '..')
    for (const name of ['_shared', ...catalog.map(item => 'pmcoder-' + item.id)]) {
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
  const dir = mkdtempSync(join(tmpdir(), 'pmcoder-native-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('按技能描述区分单点设计、完整交付与两类审查', () => {
  assert.equal(catalog.length, 13)
  assert.equal(new Set(catalog.map(item => item.domain)).size, 6)
  for (const [id, term] of Object.entries({ 'api-data': 'OpenAPI', grilling: '追问', poc: '技术可行性',
    plan: 'plan.md', apply: '实施开发计划', review: '独立复核', qa: '浏览器 QA' })) {
    assert.deepEqual(catalog.filter(item => item.description.includes(term)).map(item => item.id), [id])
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

const hosts = { codex: '.agents', claude: '.claude', pi: '.pi', opencode: '.opencode' }
for (const [host, folder] of Object.entries(hosts)) {
  test(host + ' 单项选装时交付主技能资料，项目指引可单独使用', t => {
    const dir = workspace(t)
    const guide = init(dir, { host }).files[0].path
    assert.doesNotMatch(readFileSync(guide, 'utf8'), /references\//)
    install(dir, { host, skills: 'api-data' })
    const main = join(dir, folder, 'skills/pmcoder')
    for (const file of ['SKILL.md', ...describe('main').assets]) {
      const path = join(main, file)
      for (const token of markdown.parse(readFileSync(path, 'utf8'), {})) {
        for (const link of token.children ?? []) {
          if (link.type === 'link_open') assert.ok(existsSync(join(dirname(path), link.attrGet('href'))), file)
        }
      }
    }
  })

  for (const { id, file } of catalog) {
    test(host + ' 单独选装 ' + id + ' 可直接读取方法与全部相对引用', t => {
      const dir = workspace(t)
      init(dir, { host })
      install(dir, { host, skills: 'id:' + id })
      const base = join(dir, folder, 'skills')
      const name = 'pmcoder-' + id
      assert.deepEqual(readdirSync(base).sort(), ['pmcoder', name])
      const { attributes, body } = frontMatter(readFileSync(join(base, file), 'utf8'))
      const method = describe(id)
      assert.deepEqual(attributes.metadata.artifacts ?? {}, method.artifacts)
      assert.ok(body.includes(method.method))
      assert.match(body, /^\s*# /)
      for (const resource of ['SKILL.md', ...method.assets]) {
        const source = join(base, name, resource)
        assert.ok(existsSync(source), resource)
        if (!resource.endsWith('.md')) continue
        const tokens = markdown.parse(readFileSync(source, 'utf8'), {})
        for (const link of tokens.flatMap(token => token.children ?? [])) {
          if (link.type !== 'link_open') continue
          const target = link.attrGet('href').split('#')[0]
          if (!target || URL.canParse(target)) continue
          assert.ok(existsSync(join(dirname(source), target)), resource + ' → ' + target)
        }
      }
      assert.deepEqual(install(dir, { host }).skills, [id])
      assert.ok(doctor(dir, { host }).ok)
    })
  }
}

test('自管模板阻止整批更新，恢复后补齐缺失的资料', t => {
  const dir = workspace(t)
  init(dir)
  install(dir, { skills: 'api-data' })
  const base = join(dir, '.agents/skills/pmcoder-api-data')
  const template = join(base, 'templates/api-ipc.md')
  const reference = join(base, 'references/restful-api-guide.md')
  const original = readFileSync(template)
  writeFileSync(template, '用户内容')
  rmSync(reference)
  assert.throws(() => install(dir), /api-ipc/)
  assert.equal(readFileSync(template, 'utf8'), '用户内容')
  assert.equal(existsSync(reference), false)
  assert.equal(doctor(dir).ok, false)
  writeFileSync(template, original)
  install(dir)
  assert.equal(doctor(dir).ok, true)
})
