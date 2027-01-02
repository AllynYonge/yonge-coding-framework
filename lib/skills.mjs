import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { dirname, join, posix, resolve, win32 } from 'node:path'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import fg from 'fast-glob'
import frontMatter from 'front-matter'
import MarkdownIt from 'markdown-it'
import picomatch from 'picomatch'
import { z } from 'zod'
import { fail, inside } from './project.mjs'

export const skillsRoot = resolve(import.meta.dirname, '../skills')
const identifier = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const markdown = new MarkdownIt()
const resourcePattern = '{references,templates,agents,patterns,assets}/**/*'
const ignore = ['**/__pycache__/**', '**/*.pyc', '**/node_modules/**']
const isResource = picomatch(resourcePattern, { ignore })
const artifactTypes = z.record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), z.record(z.string(), z.unknown())).default({})

function discover({ file, attributes, body }) {
  const { name, description, metadata } = attributes
  if (file !== name + '/SKILL.md' || !body.trim() || !description?.trim()) {
    fail('SKILL', file, '核对目录名、名称、描述与正文')
  }
  const id = identifier.parse(name.startsWith('truss-') ? name.slice('truss-'.length) : name)
  const domain = identifier.parse(metadata.domain)
  const inputs = metadata.inputs.split(',').map(value => z.string().trim().min(1).parse(value))
  const artifacts = artifactTypes.parse(metadata.artifacts)
  return { id, dir: dirname(file), domain, description: description.trim(), inputs, artifacts, file }
}

// 声明 metadata.domain 的目录即可分发的专业技能，主技能与仓库自用技能不声明。
function loadCatalog() {
  const items = fg.sync('*/SKILL.md', { cwd: skillsRoot, followSymbolicLinks: false }).sort()
    .map(file => ({ file, ...frontMatter(readFileSync(join(skillsRoot, file), 'utf8')) }))
    .filter(({ file, attributes }) => file !== 'truss/SKILL.md' && attributes.metadata?.domain !== undefined)
    .map(discover)
  const ids = new Set()
  for (const { id, file } of items) {
    if (ids.has(id)) fail('SKILL', file, '技能 id 重复：' + id)
    ids.add(id)
  }
  return items
}

export const catalog = loadCatalog()

function skill(id) {
  const item = catalog.find(entry => entry.id === id)
  if (!item) fail('SKILL', String(id), '可用入口：main, ' + catalog.map(item => item.id).join(', '))
  return item
}

export function skillDir(id) {
  return id === 'main' ? 'truss' : skill(id).dir
}

function discoverTools(id) {
  const dir = inside(skillsRoot, skillDir(id) + '/scripts')
  const files = fg.sync('*.mjs', { cwd: dir, followSymbolicLinks: false, ignore: ['*.test.mjs'] })
  const tools = new Map()
  for (const file of files.sort()) {
    const name = file.slice(0, -4)
    if (identifier.safeParse(name).success) tools.set(name, join(dir, file))
  }
  return tools
}

export function artifactRegistry(root, folders) {
  const registry = new Map()
  function register(skill, artifacts, source) {
    for (const [type, declaration] of Object.entries(artifacts)) {
      const candidates = registry.get(type) ?? []
      const candidate = { ...declaration, skill }
      if (candidates.some(({ source, ...item }) => isDeepStrictEqual(item, candidate))) continue
      candidates.push({ ...candidate, source })
      registry.set(type, candidates)
    }
  }
  for (const { id, artifacts, file } of catalog) register(skillDir(id), artifacts, 'skills/' + file)
  for (const folder of folders) {
    const paths = fg.sync(folder + '/*/SKILL.md', { cwd: root, followSymbolicLinks: false }).sort()
    for (const file of paths) {
      const { attributes } = frontMatter(readFileSync(inside(root, file), 'utf8'))
      if (attributes.metadata?.artifacts === undefined) continue
      const name = z.string().trim().min(1).parse(attributes.name)
      const artifacts = artifactTypes.parse(attributes.metadata.artifacts)
      register(name, artifacts, file)
    }
  }
  return Object.fromEntries([...registry].map(([type, entries]) => [type, entries.length === 1 ? entries[0] : entries]))
}

// 专项工具从 npm 安装位置执行，保留调用方的工作目录。
export function runTool(id, name, args) {
  if (id !== 'main') skill(id)
  const tools = discoverTools(id)
  if (!tools.has(name)) {
    const fix = tools.size ? '可用工具：' + [...tools.keys()].join(', ') : '该技能没有公开工具，请核对技能 ID'
    fail('TOOL', id + ' ' + String(name), fix)
  }
  const result = spawnSync(process.execPath, [tools.get(name), ...args], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.signal) fail('TOOL', result.signal, '核对工具的运行环境与中断原因')
  process.exitCode = result.status
}

export function resourceIndex(root) {
  const index = join(root, '.truss-files.json')
  if (lstatSync(index, { throwIfNoEntry: false })?.isSymbolicLink()) fail('LINK', index, '检查技能资源清单路径')
  const previous = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : {}
  return { index, previous }
}

function* resourceLinks(file, source) {
  const { body, bodyBegin } = frontMatter(readFileSync(source, 'utf8'))
  let line = bodyBegin
  for (const token of markdown.parse(body, {})) {
    if (token.map) line = bodyBegin + token.map[0]
    if (token.type !== 'inline') continue
    for (const child of token.children) {
      if (child.type === 'softbreak' || child.type === 'hardbreak') line++
      if (child.type !== 'link_open' && child.type !== 'image') continue
      const href = child.attrGet(child.type === 'image' ? 'src' : 'href')
      const [target] = href.split(/[?#]/)
      if (!target || target.startsWith('//') || (URL.canParse(target) && !win32.isAbsolute(target))) continue
      const path = decodeURIComponent(target)
      const name = posix.join(posix.dirname(file), path)
      const location = `${source}:${line} → ${href}`
      if (win32.isAbsolute(path) || path.includes('\\') || !isResource(name)) {
        fail('RESOURCE', location, '使用技能资源目录内的相对路径')
      }
      yield { name, location }
    }
  }
}

export function assets(id) {
  const dir = inside(skillsRoot, skillDir(id))
  const main = inside(skillsRoot, skillDir('main'))
  const previous = id === 'main' ? {} : resourceIndex(dir).previous
  const files = new Map([['SKILL.md', inside(dir, 'SKILL.md')]])
  const paths = fg.sync(resourcePattern, { cwd: dir, followSymbolicLinks: false, ignore })
  for (const path of paths.sort()) {
    if (!Object.hasOwn(previous, path)) files.set(path, inside(dir, path))
  }
  // Map 迭代会继续访问新加入的依赖，同一路径只解析一次。
  for (const [file, source] of files) {
    if (!/\.(md|markdown)$/i.test(file)) continue
    for (const { name, location } of resourceLinks(file, source)) {
      if (files.has(name)) continue
      inside(dir, name)
      const shared = inside(main, name)
      if (!lstatSync(shared, { throwIfNoEntry: false })?.isFile()) {
        fail('RESOURCE', location, '核对当前技能和主技能中的资源路径 ' + name)
      }
      files.set(name, shared)
    }
  }
  files.delete('SKILL.md')
  return files
}

export function describe(id) {
  const item = id === 'main' ? { id, dir: 'truss', file: 'truss/SKILL.md' } : skill(id)
  const { body } = frontMatter(readFileSync(join(skillsRoot, item.file), 'utf8'))
  return { ...item, method: body.trim(), tools: [...discoverTools(id).keys()], assets: [...assets(id).keys()] }
}
