import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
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
const stage = z.enum(['planning', 'implementing', 'verifying', 'publishable'])
const attachment = z.strictObject({
  stages: z.array(stage).min(1).refine(values => new Set(values).size === values.length, '阶段不能重复'),
  when: z.string().trim().min(1),
})

function readAttach(value, source) {
  if (value === undefined) return
  const result = attachment.safeParse(value)
  if (result.success) return result.data
  const details = result.error.issues.map(issue => ['metadata.attach', ...issue.path].join('.') + ' ' + issue.message)
  fail('SKILL_ATTACH', source + ': ' + details.join('、'), '核对 stages 阶段数组和非空 when 条件')
}

function discover({ file, attributes, body }) {
  const { name, description, metadata } = attributes
  if (file !== name + '/SKILL.md' || !body.trim() || !description?.trim()) {
    fail('SKILL', file, '核对目录名、名称、描述与正文')
  }
  const id = identifier.parse(name.startsWith('truss-') ? name.slice('truss-'.length) : name)
  const domain = identifier.parse(metadata.domain)
  const inputs = metadata.inputs.split(',').map(value => z.string().trim().min(1).parse(value))
  const artifacts = artifactTypes.parse(metadata.artifacts)
  const attach = readAttach(metadata.attach, file)
  return { id, dir: dirname(file), domain, description: description.trim(), inputs, artifacts, file, attach }
}

function skillFiles(cwd, followSymbolicLinks = false) {
  return fg.sync('*/SKILL.md', { cwd, followSymbolicLinks }).sort()
}

function readSkill(file) {
  return frontMatter(readFileSync(file, 'utf8'))
}

// 声明 metadata.domain 的目录即可分发的专业技能，主技能与仓库自用技能不声明。
function loadCatalog() {
  const items = skillFiles(skillsRoot)
    .map(file => ({ file, ...readSkill(join(skillsRoot, file)) }))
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

function installedDeclaration(file, parsed) {
  let target, declaration
  try {
    if (!lstatSync(file).isFile()) return {}
    target = realpathSync(file)
    if (parsed.has(target)) return parsed.get(target)
    const { attributes: { name, metadata }, body } = readSkill(target)
    declaration = body.trim() && name ? { skill: name, attach: readAttach(metadata?.attach, target) } : {}
  } catch (error) {
    declaration = { error }
  }
  if (target) parsed.set(target, declaration)
  return declaration
}

// 真实路径决定声明，安装入口决定宿主、优先级和报错位置。
function* installedEntries(root, locations, errors) {
  const parsed = new Map(catalog.map(({ file, dir, attach }) => [join(skillsRoot, file), { skill: dir, attach }]))
  const local = new Set()
  for (const { folder, host, scope } of locations) {
    const cwd = resolve(root, folder)
    let files
    try {
      files = skillFiles(cwd, true)
    } catch (error) {
      errors.push({ source: folder, code: error.code, message: error.message, fix: '核对技能目录的读取权限' })
      continue
    }
    for (const path of files) {
      if (scope === 'global' && local.has(path)) continue
      if (scope === 'project') local.add(path)
      const source = scope === 'global' ? join(folder, path) : posix.join(folder, path)
      const { skill, attach, error } = installedDeclaration(join(cwd, path), parsed)
      if (error) {
        errors.push({ source, code: error.code ?? 'SKILL', message: error.message, fix: error.fix ?? '核对技能 frontmatter' })
      } else if (skill && path === skill + '/SKILL.md') {
        yield { skill, host, scope, source, attach }
      }
    }
  }
}

export function installedSkills(root, locations, phase) {
  const skills = new Map()
  const errors = []
  for (const { attach, ...entry } of installedEntries(root, locations, errors)) {
    const current = skills.get(entry.skill)
    const matches = attach?.stages.includes(phase)
    if (current && (current.reasons.length || !matches)) continue
    skills.set(entry.skill, { ...entry, when: attach?.when, reasons: matches ? ['stage'] : [] })
  }
  return { skills, errors }
}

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

export function artifactRegistry(root, locations) {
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
  for (const { folder } of locations) {
    for (const file of skillFiles(join(root, folder))) {
      const source = posix.join(folder, file)
      const { attributes: { name, metadata } } = readSkill(inside(root, source))
      if (metadata?.artifacts !== undefined) register(z.string().trim().min(1).parse(name), artifactTypes.parse(metadata.artifacts), source)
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
