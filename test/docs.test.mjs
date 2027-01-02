import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import fg from 'fast-glob'
import GithubSlugger from 'github-slugger'
import { toString as mdText } from 'mdast-util-to-string'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import { catalog, describe } from '../lib/skills.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const markdown = unified().use(remarkParse).use(remarkGfm)

function parseDoc(file) {
  const tree = markdown.parse(readFileSync(file, 'utf8'))
  const slugger = new GithubSlugger()
  const anchors = new Set()
  const links = []
  visit(tree, (node) => {
    if (node.type === 'heading') {
      const slug = slugger.slug(mdText(node).trim())
      anchors.add(slug)
      anchors.add(slug.toLowerCase())
    }
    if (node.type === 'link') {
      links.push({ url: node.url, line: node.position?.start.line ?? 1 })
    }
  })
  return { anchors, links }
}

test('文档目录保持最多两级且全部挂载在 docs/README.md', () => {
  const docs = fg.sync('docs/**/*.md', { cwd: repo, followSymbolicLinks: false }).sort()
  assert.ok(docs.includes('docs/README.md'), '缺少文档中心入口 docs/README.md')
  const index = parseDoc(path.join(repo, 'docs/README.md'))
  const linked = new Set(
    index.links
      .map(({ url }) => url.split('#')[0])
      .filter((target) => target && !/^[a-z]+:/i.test(target))
      .map((target) => path.posix.normalize(path.posix.join('docs', target))),
  )
  for (const file of docs) {
    const depth = file.split('/').length - 1
    assert.ok(depth <= 2, `文档路径超过两级目录：${file}`)
    if (file !== 'docs/README.md') {
      assert.ok(linked.has(file), `文档未挂载在 docs/README.md：${file}`)
    }
  }
})

test('正式文档的站内相对链接与锚点全部有效', () => {
  const files = [
    'README.md',
    'CHANGELOG.md',
    'CONTRIBUTING.md',
    ...fg.sync('docs/**/*.md', { cwd: repo, followSymbolicLinks: false }).sort(),
  ]
  const parsed = new Map(files.map((rel) => [rel, parseDoc(path.join(repo, rel))]))
  const broken = []

  for (const rel of files) {
    const source = path.join(repo, rel)
    for (const { url, line } of parsed.get(rel).links) {
      if (!url || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) continue
      const [rawTarget, rawHash] = url.split('#')
      const targetPath = rawTarget ? path.resolve(path.dirname(source), decodeURIComponent(rawTarget)) : source
      if (!existsSync(targetPath) || !statSync(targetPath).isFile()) {
        broken.push(`${rel}:${line} 目标文件不存在 → ${url}`)
        continue
      }
      if (rawHash) {
        const anchor = decodeURIComponent(rawHash)
        const targetRel = path.relative(repo, targetPath).split(path.sep).join('/')
        const targetDoc = parsed.get(targetRel) ?? parseDoc(targetPath)
        if (!targetDoc.anchors.has(anchor) && !targetDoc.anchors.has(anchor.toLowerCase())) {
          broken.push(`${rel}:${line} 锚点不存在 → ${url}`)
        }
      }
    }
  }

  assert.deepEqual(broken, [])
})

test('package.json 打包清单覆盖全部 1.0.0 文档与发布说明', () => {
  const pkg = JSON.parse(readFileSync(path.join(repo, 'package.json'), 'utf8'))
  assert.ok(pkg.files.includes('docs/**/*.md'), 'package.json files 需包含 docs/**/*.md')
  assert.ok(pkg.files.includes('CHANGELOG.md'), 'package.json files 需包含 CHANGELOG.md')
  assert.ok(pkg.files.includes('CONTRIBUTING.md'), 'package.json files 需包含 CONTRIBUTING.md')
})

test('技能与工具参考文档与源码元数据和公开工具保持一致', () => {
  const content = readFileSync(path.join(repo, 'docs/reference/skills-and-tools.md'), 'utf8')
  for (const skill of catalog) {
    assert.ok(content.includes(`\`${skill.dir}\``), `缺少技能目录说明：${skill.dir}`)
    assert.ok(content.includes(`\`${skill.id}\``), `缺少技能 ID 说明：${skill.id}`)
    assert.ok(content.includes(`\`${skill.domain}\``), `缺少领域说明：${skill.domain}`)
    for (const artifactId of Object.keys(skill.artifacts)) {
      assert.ok(content.includes(`\`${artifactId}\``), `缺少注册产物类型：${artifactId}`)
    }
    if (skill.attach) {
      for (const stage of skill.attach.stages) {
        assert.ok(content.includes(`\`${stage}\``), `缺少阶段挂载说明：${skill.dir} -> ${stage}`)
      }
    }
    for (const tool of describe(skill.id).tools) {
      assert.ok(content.includes(`truss tool ${skill.id} ${tool}`), `缺少公开工具说明：truss tool ${skill.id} ${tool}`)
    }
  }
  for (const tool of describe('main').tools) {
    assert.ok(content.includes(`truss tool main ${tool}`), `缺少主技能公开工具说明：truss tool main ${tool}`)
  }
})

test('工作流指南覆盖全部内置场景预设，CLI 参考覆盖全部命令与子命令', () => {
  const workflowDoc = readFileSync(path.join(repo, 'docs/guides/workflows-and-schemas.md'), 'utf8')
  const presets = fg.sync('lib/presets/*.yaml', { cwd: repo }).map((file) => path.basename(file, '.yaml')).sort()
  for (const preset of presets) {
    assert.ok(workflowDoc.includes(`\`${preset}\``), `缺少内置场景预设说明：${preset}`)
  }

  const cliDoc = readFileSync(path.join(repo, 'docs/reference/cli.md'), 'utf8')
  for (const cmd of ['init', 'doctor', 'tool', 'context', 'change', 'impact', 'check']) {
    assert.ok(cliDoc.includes(`### \`truss ${cmd}\``), `CLI 参考缺少顶层命令章节：truss ${cmd}`)
  }
  for (const sub of ['list', 'create', 'schema', 'show', 'scope', 'stage', 'publish']) {
    assert.ok(cliDoc.includes(`\`${sub}`), `CLI 参考缺少 change 子命令：${sub}`)
  }
})
