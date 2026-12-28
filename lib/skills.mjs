import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import fg from 'fast-glob'
import frontMatter from 'front-matter'
import { z } from 'zod'
import { fail, inside } from './project.mjs'

export const skillsRoot = resolve(import.meta.dirname, '../skills')
const identifier = z.string().regex(/^[a-z]+(?:-[a-z]+)*$/)
const resources = z.strictObject({
  shared: z.record(z.string().regex(/^(references|assets)\/[a-z0-9.-]+$/), z.string().min(1)).default({}),
  tools: z.array(identifier).default([]),
})
const artifactTypes = z.record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), z.record(z.string(), z.unknown())).default({})

function discover(file) {
  const { attributes, body } = frontMatter(readFileSync(join(skillsRoot, file), 'utf8'))
  const { name, description, metadata } = attributes
  if (file !== name + '/SKILL.md' || !body.trim() || !description?.trim()) {
    fail('SKILL', file, '核对目录名、名称、描述与正文')
  }
  const id = identifier.parse(name.slice('pmcoder-'.length))
  const domain = identifier.parse(metadata.domain)
  const inputs = metadata.inputs.split(',').map(value => z.string().trim().min(1).parse(value))
  const artifacts = artifactTypes.parse(metadata.artifacts)
  return { id, domain, description: description.trim(), inputs, artifacts, file }
}

export const catalog = fg.sync('pmcoder-*/SKILL.md', { cwd: skillsRoot, followSymbolicLinks: false }).sort().map(discover)

function skill(id) {
  const item = catalog.find(entry => entry.id === id)
  if (!item) fail('SKILL', String(id), '可用入口：main, ' + catalog.map(item => item.id).join(', '))
  return item
}

function skillDir(id) {
  return id === 'main' ? 'pmcoder' : 'pmcoder-' + id
}

function manifest(id) {
  const path = join(skillsRoot, skillDir(id), 'resources.json')
  const config = resources.parse(existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {})
  const tools = new Map()
  for (const name of config.tools) {
    const file = inside(skillsRoot, skillDir(id) + '/scripts/' + name + '.mjs')
    if (!existsSync(file) || tools.has(name)) fail('RESOURCE', file, '核对工具文件和重复声明')
    tools.set(name, file)
  }
  return { ...config, tools }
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
  const { tools } = manifest(id)
  if (!tools.has(name)) {
    const fix = tools.size ? '可用工具：' + [...tools.keys()].join(', ') : '该技能未声明工具，请核对技能 ID'
    fail('TOOL', id + ' ' + String(name), fix)
  }
  const result = spawnSync(process.execPath, [tools.get(name), ...args], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.signal) fail('TOOL', result.signal, '核对工具的运行环境与中断原因')
  process.exitCode = result.status
}

export function sharedAssets(id) {
  const files = new Map()
  for (const [name, file] of Object.entries(manifest(id).shared)) {
    const source = inside(skillsRoot, file)
    if (!existsSync(source)) fail('RESOURCE', file, '核对资源声明和安装包内容')
    files.set(name, source)
  }
  return files
}

export function assets(id) {
  const files = new Map()
  const dir = join(skillsRoot, skillDir(id))
  const paths = fg.sync('{references,templates,agents,patterns,assets}/**/*', {
    cwd: dir, followSymbolicLinks: false, ignore: ['**/__pycache__/**', '**/*.pyc', '**/node_modules/**'],
  })
  for (const path of paths.sort()) files.set(path, join(dir, path))
  for (const [name, source] of sharedAssets(id)) {
    if (files.has(name)) fail('RESOURCE', name, '为共享资料指定唯一位置')
    files.set(name, source)
  }
  return files
}

export function describe(id) {
  const item = id === 'main' ? { id, file: 'pmcoder/SKILL.md' } : skill(id)
  const { body } = frontMatter(readFileSync(join(skillsRoot, item.file), 'utf8'))
  return { ...item, method: body.trim(), tools: [...manifest(id).tools.keys()], assets: [...assets(id).keys()] }
}
