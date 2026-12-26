import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import test from 'node:test'
import frontMatter from 'front-matter'
import catalog from '../domains/catalog.json' with { type: 'json' }

const domains = join(import.meta.dirname, '../domains')

test('源码仓库两宿主按清单加载当前工作树中的专业方法', () => {
  for (const host of ['.agents', '.claude']) {
    const folder = join(import.meta.dirname, '..', host, 'skills')
    for (const { id, description } of catalog) {
      const name = 'pmcoder-' + id
      const entry = frontMatter(readFileSync(join(folder, name, 'SKILL.md'), 'utf8'))
      assert.equal(entry.attributes.name, name)
      assert.equal(entry.attributes.description, description)
      assert.ok(entry.body.includes('node bin/pmcoder.mjs skill ' + id + '`'), name)
    }
  }
})

test('六领域各动作可单独选择，所有方法文件都能从清单发现', () => {
  const groups = new Set(catalog.map(entry => entry.domain))
  assert.deepEqual(groups, new Set(['product', 'architecture', 'design', 'contracts', 'testing', 'review']))
  assert.equal(new Set(catalog.map(entry => entry.id)).size, catalog.length)
  const files = globSync('**/*.md', { cwd: domains }).map(file => file.replaceAll(sep, '/'))
  assert.deepEqual(catalog.map(entry => entry.file).sort(), files.sort())
  for (const { id, domain, file, description, inputs } of catalog) {
    assert.ok(inputs.length && inputs.every(value => value.trim()), id)
    assert.match(id, /^(?!pmcoder-)[a-z]+(?:-[a-z]+)*$/)
    assert.ok(description.trim(), id)
    assert.ok(file.startsWith(domain + '/'), id)
    const method = readFileSync(join(domains, file), 'utf8')
    assert.match(method, /^# .+\n\n\S/, id)
    assert.doesNotMatch(method, /SKILL\.md|skills\/|pmcoder skill [a-z]/, id)
  }
})

test('从宿主可见的描述区分单项设计、完整交付、验证和独立复核', () => {
  const triggers = {
    grilling: '追问',
    api: 'API',
    sdd: '完整 SDD',
    poc: '技术可行性',
    'code-review': '代码审查',
    'independent-review': '独立复核',
    qa: '浏览器 QA',
  }
  for (const [id, trigger] of Object.entries(triggers)) {
    const matches = catalog.filter(entry => entry.description.includes(trigger))
    assert.deepEqual(matches.map(entry => entry.id), [id], trigger)
  }
})
