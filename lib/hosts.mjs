import { hash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs'
import os from 'node:os'
import { dirname, join, resolve, relative, isAbsolute, sep } from 'node:path'
import lockfile from 'proper-lockfile'
import writeFileAtomic from 'write-file-atomic'
import { stringify } from 'yaml'
import frontMatter from 'front-matter'
import catalog from '../domains/catalog.json' with { type: 'json' }
import { fail } from './project.mjs'

const hosts = {
  codex: { guide: 'AGENTS.md', dir: '.agents' },
  claude: { guide: 'CLAUDE.md', dir: '.claude' },
  pi: { guide: 'AGENTS.md', dir: '.pi', globalDir: '.pi/agent' },
  opencode: { guide: 'AGENTS.md', dir: '.opencode', globalDir: '.config/opencode' },
}

const mainSkill = frontMatter(readFileSync(new URL('../skills/pmcoder/SKILL.md', import.meta.url), 'utf8'))
const instructions = mainSkill.body.trim()

function selectHosts(root, host, global) {
  const names = Object.keys(hosts)
  if (host === 'all') return names
  if (host !== undefined) {
    if (!names.includes(host)) throw new Error(`未知宿主 ${host}，请选择 ${names.join(', ')} 或 all`)
    return [host]
  }
  const detected = names.filter(name => {
    const config = hosts[name]
    if (name === 'codex' && existsSync(join(root, '.codex'))) return true
    if (global && config.globalDir && existsSync(join(root, config.globalDir))) return true
    return existsSync(join(root, config.dir))
  })
  if (detected.length) return detected
  return existsSync(join(root, 'CLAUDE.md')) && !existsSync(join(root, 'AGENTS.md')) ? ['claude'] : ['codex']
}

function selectSkills(skills) {
  if (skills === undefined) return catalog
  const tokens = new Set(skills.split(',').map(token => token.trim()))
  const selected = new Set()
  for (const token of tokens) {
    const matches = catalog.filter(({ id, domain }) => token === id || token === domain || token === 'id:' + id)
    if (!matches.length) {
      throw new Error(`未知领域或动作「${token}」，请使用 pmcoder skill 查询`)
    }
    for (const entry of matches) selected.add(entry)
  }
  return catalog.filter(entry => selected.has(entry))
}

const start = '<!-- pmcoder:start -->'
const end = '<!-- pmcoder:end -->'

function guideText(current = '') {
  const newline = current.includes('\r\n') ? '\r\n' : '\n'
  const block = [start, '## PMCoder', '', instructions, end].join('\n').replaceAll('\n', newline)
  const first = current.indexOf(start)
  const last = current.indexOf(end)
  if (first === -1 && last === -1) {
    const prefix = current && !current.endsWith('\n') ? current + newline : current
    return prefix + block + newline
  }
  if (first < 0 || last < first || first !== current.lastIndexOf(start) || last !== current.lastIndexOf(end)) {
    return null
  }
  return current.slice(0, first) + block + current.slice(last + end.length)
}

function signed(body) {
  return `${body}<!-- pmcoder:sha256 ${hash('sha256', body)} -->\n`
}

function skillText({ name, description, body, metadata }, current) {
  if (current !== undefined) {
    const marker = current.lastIndexOf('<!-- pmcoder:sha256 ')
    if (marker < 0 || signed(current.slice(0, marker)) !== current) return null
  }
  const frontmatter = stringify({ name, description, metadata }, { lineWidth: 0 })
  return signed(`---\n${frontmatter}---\n\n${body}\n\n`)
}

function inspect(path, render) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (info && !info.isFile()) return { path, status: 'conflict' }
  const current = info && readFileSync(path, 'utf8')
  const content = render(current)
  if (content === null) return { path, status: 'conflict' }
  if (current === content) return { path, status: 'current' }
  return { path, status: info ? 'outdated' : 'missing', content }
}

function targetPath(file) {
  let parent = file
  while (!lstatSync(parent, { throwIfNoEntry: false })) parent = dirname(parent)
  return resolve(realpathSync(parent), relative(parent, file))
}

function within(root, target) {
  const rel = relative(root, target)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

function managedPath(root, file, skillsDir) {
  const target = targetPath(file)
  if (!within(realpathSync(root), target) && !(skillsDir && within(skillsDir, target))) {
    fail('LINK', file, '核实受管入口链接及目标目录 ' + target)
  }
  return target
}

function guidePath(root, guide) {
  let file = join(root, guide)
  const seen = new Set()
  while (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() && !existsSync(file)) {
    if (seen.has(file)) fail('LINK', file, '检查指引的循环链接')
    seen.add(file)
    file = resolve(dirname(file), readlinkSync(file))
  }
  return managedPath(root, file)
}

function guides(root, names, updating = false, discover = false) {
  const files = new Set(names.map(name => guidePath(root, hosts[name].guide)))
  if (discover) {
    for (const guide of new Set(Object.values(hosts).map(host => host.guide))) {
      const file = guidePath(root, guide)
      if (existsSync(file) && readFileSync(file, 'utf8').includes(start)) files.add(file)
    }
  }
  const plan = []
  for (const file of files) {
    if (updating && (!existsSync(file) || !readFileSync(file, 'utf8').includes(start))) continue
    plan.push(inspect(file, guideText))
  }
  return plan
}

function entries(root, names, options, operation) {
  const { global } = options
  const local = !global && root === resolve(import.meta.dirname, '..')
  const cli = local ? 'node bin/pmcoder.mjs' : 'pmcoder'
  const skills = selectSkills(options.skills)
  const methods = skills.map(({ id, description }) => ({
    name: `pmcoder-${id}`,
    description,
    body: `执行 \`${cli} skill ${id}\`，核实 inputs 所需的项目事实，按 method 完成当前请求。`,
  }))
  return names.flatMap(name => {
    const host = hosts[name]
    const dir = global ? host.globalDir ?? host.dir : host.dir
    const folder = join(root, dir, 'skills')
    const base = global ? targetPath(folder) : managedPath(root, folder)
    const entryPath = id => managedPath(root, join(base, id, 'SKILL.md'), global && base)
    const main = entryPath('pmcoder')
    const existing = existsSync(main) ? readFileSync(main, 'utf8') : ''
    const recorded = frontMatter(existing).attributes.metadata?.actions
    const selected = new Set(typeof recorded === 'string' ? recorded.split(',') : [])
    const external = new Set()
    for (const item of catalog) {
      const name = 'pmcoder-' + item.id
      const file = entryPath(name)
      if (!existsSync(file)) continue
      if (file !== join(base, name, 'SKILL.md') && !readFileSync(file, 'utf8').includes('<!-- pmcoder:sha256 ')) {
        external.add(name)
        selected.delete(item.id)
      } else {
        selected.add(item.id)
      }
    }
    if (operation === 'install') for (const item of skills) selected.add(item.id)
    const planned = methods.filter(method => operation === 'install' || options.skills !== undefined || external.has(method.name) || selected.has(method.name.slice('pmcoder-'.length)))
    if (operation === 'install' || existing || selected.size || global || options.skills !== undefined) {
      const actions = catalog.filter(item => selected.has(item.id)).map(item => item.id).join(',')
      const body = local ? instructions.replaceAll('`pmcoder ', '`node bin/pmcoder.mjs ') : instructions
      planned.unshift({ ...mainSkill.attributes, body, metadata: { actions } })
    }
    return planned.map(method => {
      const path = entryPath(method.name)
      const entry = inspect(path, current => skillText(method, current))
      if (operation !== 'install' && entry.status === 'conflict' && (external.has(method.name) ||
        (method.name === 'pmcoder' && path !== join(base, method.name, 'SKILL.md') && !existing.includes('<!-- pmcoder:sha256 ')))) {
        entry.status = 'external'
      }
      return { ...entry, id: method.name, host: name }
    })
  })
}

function apply(root, plan) {
  mkdirSync(root, { recursive: true })
  const release = lockfile.lockSync(root, { lockfilePath: join(root, '.pmcoder-hosts.lock') })
  try {
    const files = plan()
    const conflicts = files.filter(file => file.status === 'conflict')
    if (conflicts.length) {
      throw new Error(`入口冲突，本次未写入。请核对受管标记或移走定制入口后重试：${conflicts.map(file => file.path).join(', ')}`)
    }
    return files.map(({ path, status, content }) => {
      if (status === 'current') return { path, status }
      mkdirSync(dirname(path), { recursive: true })
      writeFileAtomic.sync(path, content)
      return { path, status: status === 'missing' ? 'created' : 'updated' }
    })
  } finally {
    release()
  }
}

export function init(root, options = {}) {
  const project = resolve(root)
  const names = selectHosts(project, options.host)
  const files = apply(project, () => guides(project, names))
  return { hosts: names, skills: catalog.map(skill => skill.id), files }
}

export function install(root, options = {}) {
  const target = options.global ? os.homedir() : resolve(root)
  const names = selectHosts(target, options.host, options.global)
  const skills = selectSkills(options.skills)
  const files = apply(target, () => entries(target, names, options, 'install'))
  return { hosts: names, skills: skills.map(skill => skill.id), files }
}

function ids(entries) {
  return catalog.filter(skill => entries.some(entry => entry.status !== 'external' && entry.id === 'pmcoder-' + skill.id)).map(skill => skill.id)
}

export function inspectSkills(root, host) {
  return entries(root, [host], {}, 'install')
    .map(({ path, status }) => ({ path, status }))
}

export function update(root, options = {}) {
  const target = options.global ? os.homedir() : resolve(root)
  const names = selectHosts(target, options.host, options.global)
  let skills
  const files = apply(target, () => {
    const native = entries(target, names, options, 'update').filter(entry => !['missing','external'].includes(entry.status))
    skills = ids(native)
    return options.global ? native : [...guides(target, names, true, options.host === undefined), ...native]
  })
  return { hosts: names, skills, files }
}

export function doctor(root, options = {}) {
  const target = options.global ? os.homedir() : resolve(root)
  const names = selectHosts(target, options.host, options.global)
  const files = options.global ? [] : guides(target, names, false, options.host === undefined)
  const native = entries(target, names, options, 'doctor')
  files.push(...native)
  return {
    ok: files.every(file => ['current','external'].includes(file.status)),
    hosts: names,
    skills: ids(native),
    files: files.map(({ path, status }) => ({ path, status })),
  }
}
