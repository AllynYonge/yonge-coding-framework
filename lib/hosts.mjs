import { hash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, symlinkSync, unlinkSync } from 'node:fs'
import os from 'node:os'
import { dirname, join, resolve, relative, isAbsolute, sep } from 'node:path'
import { projectGuide } from './guide.mjs'
import lockfile from 'proper-lockfile'
import writeFileAtomic from 'write-file-atomic'
import { stringify } from 'yaml'
import frontMatter from 'front-matter'
import { isCancel, multiselect } from '@clack/prompts'
import { assets, catalog, resourceIndex, skillDir, skillsRoot } from './skills.mjs'
import { fail, inside } from './project.mjs'
import { initSchemas } from './lifecycle.mjs'

const hosts = {
  codex: { guide: 'AGENTS.md', dir: '.agents' },
  claude: { guide: 'CLAUDE.md', dir: '.claude' },
  pi: { guide: 'AGENTS.md', dir: '.pi', globalDir: '.pi/agent' },
  opencode: { guide: 'AGENTS.md', dir: '.opencode', globalDir: '.config/opencode' },
}

const mainSkill = frontMatter(readFileSync(new URL('../skills/truss/SKILL.md', import.meta.url), 'utf8'))
const instructions = mainSkill.body.trim()
const sourceRoot = dirname(skillsRoot)
const { path: guideSourcePath, text: guideSource } = projectGuide(sourceRoot)
const workspace = 'truss'

// 浏览器按 playwright-core 的实际启动顺序探测：CHROME_PATH、系统安装、playwright 缓存、PATH。
function findBrowser(home) {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const system = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
    : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  const installed = system.find(existsSync)
  if (installed) return installed
  const cache = process.platform === 'darwin' ? join(home, 'Library/Caches/ms-playwright')
    : process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? join(home, 'AppData/Local'), 'ms-playwright')
      : join(home, '.cache/ms-playwright')
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter(name => name.startsWith('chromium')).sort().reverse()) {
      const hit = [
        join(cache, dir, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
        join(cache, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        join(cache, dir, 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        join(cache, dir, 'chrome-linux/chrome'),
        join(cache, dir, 'chrome-win/chrome.exe'),
      ].find(existsSync)
      if (hit) return hit
    }
  }
  if (process.platform === 'win32') return ''
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const found = spawnSync('which', [bin], { encoding: 'utf8' })
    if (found.status === 0) return found.stdout.trim()
  }
  return ''
}

// 运行环境探测：Node 版本与工作区路径是必需项，浏览器与 uv 只报告缺失。
function environment(root) {
  const checks = []
  const push = (id, required, ok, detail, fix) => checks.push({ id, required, ok, detail, ...(ok ? {} : { fix }) })
  const major = Number(process.versions.node.split('.')[0])
  push('node', true, major >= 24, process.version, '升级到 Node.js >= 24')
  const stat = lstatSync(join(root, workspace), { throwIfNoEntry: false })
  if (stat && !stat.isDirectory()) {
    push('workspace', true, false, join(root, workspace), `把 ${workspace} 换成项目内的真实目录`)
  }
  const browser = findBrowser(os.homedir())
  push('browser', false, Boolean(browser), browser || '未检测到浏览器', '安装 Google Chrome，或用 CHROME_PATH 指定浏览器可执行文件')
  const uv = spawnSync('uv', ['--version'], { encoding: 'utf8' })
  push('uv', false, uv.status === 0, uv.status === 0 ? uv.stdout.trim() : '未检测到 uv', '安装 uv 后运行 POC 与项目检索')
  return checks
}

function selectHosts(root, host, global) {
  const names = Object.keys(hosts)
  if (host === 'all') return names
  if (host !== undefined) {
    const selected = new Set([host].flat())
    for (const name of selected) {
      if (!names.includes(name)) throw new Error(`未知宿主 ${name}，请选择 ${names.join(', ')} 或 all`)
    }
    return [...selected]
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
  const raw = skills.trim()
  if (raw === 'all') return catalog
  if (raw === 'none') return []
  const tokens = new Set(raw.split(',').map(token => token.trim()))
  const selected = new Set()
  for (const token of tokens) {
    const matches = catalog.filter(({ id, domain }) => token === id || token === domain || token === 'id:' + id)
    if (!matches.length) {
      const choices = new Set(catalog.flatMap(({ id, domain }) => [domain, id]))
      fail('SKILL', '未知领域或动作「' + token + '」', '可选领域或动作：' + [...choices].join(', ') + ', all, none')
    }
    for (const entry of matches) selected.add(entry)
  }
  return catalog.filter(entry => selected.has(entry))
}

const start = '<!-- truss:start -->'
const end = '<!-- truss:end -->'

function guideText(current = '') {
  if (current && current.replace(/\r\n/g, '\n').includes(guideSource)) return current
  const newline = current.includes('\r\n') ? '\r\n' : '\n'
  const block = [start, guideSource, end].join('\n').replaceAll('\n', newline)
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
  return `${body}<!-- truss:sha256 ${hash('sha256', body)} -->\n`
}

function skillText({ name, description, body, metadata }, current) {
  if (current !== undefined) {
    const marker = current.lastIndexOf('<!-- truss:sha256 ')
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
  return targetPath(file)
}

function guides(root, names, updating = false, discover = false, link = false) {
  const links = new Map()
  const files = new Set()
  for (const name of names) {
    const guide = hosts[name].guide
    const file = guidePath(root, guide)
    if (link && !lstatSync(join(root, guide), { throwIfNoEntry: false }) && !files.has(file)) {
      links.set(file, { path: file, link: guideSourcePath, linkType: 'file', status: 'missing' })
    } else {
      links.delete(file)
      files.add(file)
    }
  }
  if (discover) {
    for (const guide of new Set(Object.values(hosts).map(host => host.guide))) {
      const file = guidePath(root, guide)
      if (existsSync(file) && readFileSync(file, 'utf8').includes(start)) {
        links.delete(file)
        files.add(file)
      }
    }
  }
  const plan = [...links.values()]
  for (const file of files) {
    if (updating && (!existsSync(file) || !readFileSync(file, 'utf8').includes(start))) continue
    plan.push(file === guideSourcePath ? { path: file, status: 'current' } : inspect(file, guideText))
  }
  return plan
}

function sourceEntries(names, skills, operation, linkOnly) {
  const methods = [{ id: 'main', file: 'truss/SKILL.md' }, ...skills]
  const links = names.flatMap(host => {
    const base = managedPath(sourceRoot, join(sourceRoot, hosts[host].dir, 'skills'))
    if (operation !== 'install' && !existsSync(base)) return []
    return methods.map(({ file }) => {
      const id = dirname(file)
      const path = join(base, id)
      const link = relative(base, join(skillsRoot, id))
      const stat = lstatSync(path, { throwIfNoEntry: false })
      if (!stat) return { host, id, path, link, status: 'missing' }
      const matches = stat.isSymbolicLink() && readlinkSync(path) === link && existsSync(join(path, 'SKILL.md'))
      return { host, id, path, status: matches ? 'current' : 'conflict' }
    })
  })
  if (linkOnly) return links
  const resources = methods.flatMap(({ id, file }) => {
    const root = inside(sourceRoot, 'skills/' + dirname(file))
    return resourcePlan(root, id, true)
  })
  return [...links, ...resources]
}

function resourcePlan(root, id, source = false) {
  const { index, previous } = resourceIndex(root)
  const files = assets(id)
  const plan = []
  const hashes = {}
  for (const file of new Set([...files.keys(), ...Object.keys(previous)])) {
    if (source && files.get(file) === join(root, file)) continue
    if (!/^(references|templates|agents|patterns|assets)\//.test(file)) fail('RESOURCE', file, '核对资源路径')
    const path = inside(root, file)
    const current = existsSync(path) ? hash('sha256', readFileSync(path)) : null
    if (!files.has(file)) {
      if (current) plan.push({ path, status: current === previous[file] ? 'obsolete' : 'conflict' })
      continue
    }
    const content = readFileSync(files.get(file))
    hashes[file] = hash('sha256', content)
    let status = 'current'
    if (!current) status = 'missing'
    else if (current !== hashes[file]) status = current === previous[file] ? 'outdated' : 'conflict'
    plan.push({ path, status, content })
  }
  if (Object.keys(hashes).length || (!source && existsSync(index))) {
    plan.push(inspect(index, () => JSON.stringify(hashes, null, 2) + '\n'))
  } else if (existsSync(index)) {
    plan.push({ path: index, status: 'obsolete' })
  }
  return plan
}

function skillFolder(root, name, global) {
  const host = hosts[name]
  return join(root, global ? host.globalDir ?? host.dir : host.dir, 'skills')
}

export const projectSkillLocations = Object.keys(hosts).map(host => ({
  host, scope: 'project', folder: skillFolder('', host, false),
}))

export function skillLocations(host) {
  if (host === undefined) return projectSkillLocations
  const local = projectSkillLocations.find(item => item.host === host)
  if (!local) fail('HOST', String(host), '指定一个宿主：' + Object.keys(hosts).join(', '))
  return [local, { host, scope: 'global', folder: skillFolder(os.homedir(), host, true) }]
}

function skillIgnore(root, names, installed) {
  return inspect(join(root, '.gitignore'), (current = '') => {
    const existing = new Set(current.split('\n').map(line => line.trim()))
    const missing = names.flatMap(name => {
      const base = `${hosts[name].dir}/skills`
      const named = installed.filter(dir => dir !== 'truss' && !dir.startsWith('truss-')).map(dir => `${base}/${dir}`)
      return [base + '/truss', base + '/truss-*', ...named]
    }).filter(rule => !existing.has(rule))
    if (!missing.length) return current
    const separator = current && !current.endsWith('\n') ? '\n' : ''
    return current + separator + missing.join('\n') + '\n'
  })
}

function hasSkills(root, name, global) {
  const folder = skillFolder(root, name, global)
  return existsSync(join(folder, 'truss', 'SKILL.md')) || catalog.some(item => existsSync(join(folder, item.dir, 'SKILL.md')))
}

function hasGlobalMain(name) {
  return existsSync(join(skillFolder(os.homedir(), name, true), 'truss', 'SKILL.md'))
}

function hasGlobalSkill(name, id) {
  const folder = skillFolder(os.homedir(), name, true)
  return existsSync(join(folder, 'truss', 'SKILL.md')) && existsSync(join(folder, skillDir(id), 'SKILL.md'))
}

function linkedEntries(base, host, options, skills, installing) {
  const inspectDir = id => {
    const path = join(base, id)
    const link = join(skillsRoot, id)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    let status = 'missing'
    if (stat) {
      const matches = stat.isSymbolicLink() && existsSync(join(path, 'SKILL.md')) && realpathSync(path) === link
      status = matches ? 'current' : 'conflict'
    }
    return { host, id, path, link, status, symlink: stat?.isSymbolicLink() }
  }
  const main = inspectDir('truss')
  const actions = new Map(catalog.map(item => [item, inspectDir(dirname(item.file))]))
  const installed = [...actions.values()].filter(entry => entry.status !== 'missing')
  const frameworkMain = main.status === 'current' ||
    (main.symlink && within(skillsRoot, resolve(base, readlinkSync(main.path))))
  if (!options.link && !frameworkMain && !installed.some(entry => entry.status === 'current')) return

  const first = main.status === 'missing' && !installed.length
  const selected = options.skills === undefined && !first ? installed : skills.filter(item =>
    installing || options.global || actions.get(item).status !== 'missing' || !hasGlobalSkill(host, item.id)
  ).map(item => actions.get(item))
  return [main, ...selected]
}

function entries(root, names, options, operation) {
  if (options.skills?.trim() === 'none') return []
  const { global } = options
  const skills = selectSkills(options.skills)
  if (!global && root === sourceRoot) return sourceEntries(names, skills, operation, options.link)
  return names.flatMap(name => {
    const folder = skillFolder(root, name, global)
    const base = global ? targetPath(folder) : managedPath(root, folder)
    const installing = operation === 'install'
    const links = linkedEntries(base, name, options, skills, installing)
    if (links) return links
    const entryPath = id => managedPath(root, join(base, id, 'SKILL.md'), global && base)
    const main = entryPath('truss')
    const existing = existsSync(main) ? readFileSync(main, 'utf8') : ''
    const recorded = frontMatter(existing).attributes.metadata?.actions
    const selected = new Set(typeof recorded === 'string' ? recorded.split(',') : [])
    const apiData = catalog.find(item => item.id === 'api-data')
    const migrate = selected.delete(apiData.domain)
    if (migrate) selected.add(apiData.id)
    const external = new Set()
    for (const item of catalog) {
      const name = item.dir
      const file = entryPath(name)
      if (!existsSync(file)) continue
      if (file !== join(base, name, 'SKILL.md') && !readFileSync(file, 'utf8').includes('<!-- truss:sha256 ')) {
        external.add(name)
        selected.delete(item.id)
      } else {
        selected.add(item.id)
      }
    }
    const firstInstall = installing && !existing && !selected.size
    const explicit = options.skills !== undefined
    if (installing && (explicit || firstInstall)) {
      for (const item of skills) {
        if (explicit || !external.has('truss-' + item.id)) selected.add(item.id)
      }
    }
    const planned = catalog.filter(item => {
      if (explicit) {
        if (!installing && !global && !selected.has(item.id) && !existsSync(join(base, 'truss-' + item.id)) && hasGlobalSkill(name, item.id)) {
          return false
        }
        return skills.includes(item) || (migrate && item === apiData)
      }
      return external.has('truss-' + item.id) || selected.has(item.id)
    }).map(({ file }) => {
      const { attributes, body } = frontMatter(readFileSync(join(skillsRoot, file), 'utf8'))
      return { ...attributes, body: body.trim() }
    })
    const globalSatisfied = !installing && !global && explicit && !existing && !selected.size && !planned.length && hasGlobalMain(name)
    if (!globalSatisfied && (installing || existing || selected.size || global || explicit)) {
      const actions = catalog.filter(item => selected.has(item.id)).map(item => item.id).join(',')
      planned.unshift({ ...mainSkill.attributes, body: instructions, metadata: { actions } })
    }
    return planned.flatMap(method => {
      if (migrate && method.name === apiData.dir) {
        const from = join(base, 'truss-' + apiData.domain)
        const to = join(base, method.name)
        if (lstatSync(from, { throwIfNoEntry: false })?.isDirectory()) {
          if (lstatSync(to, { throwIfNoEntry: false })) return [{ path: to, status: 'conflict' }]
          const source = inspect(join(from, 'SKILL.md'), current => skillText(method, current))
          const files = [...resourcePlan(from, apiData.id), { ...source, id: method.name, host: name }]
          return [{ path: to, from, status: 'outdated' }, ...files.map(file => ({ ...file, path: join(to, relative(from, file.path)) }))]
        }
      }
      const path = entryPath(method.name)
      const entry = inspect(path, current => skillText(method, current))
      if ((!installing || !explicit) && entry.status === 'conflict' && (external.has(method.name) ||
        (method.name === 'truss' && path !== join(base, method.name, 'SKILL.md') && !existing.includes('<!-- truss:sha256 ')))) {
        entry.status = 'external'
      }
      const primary = { ...entry, id: method.name, host: name }
      if (entry.status === 'external' || entry.status === 'conflict') return [primary]
      const target = managedPath(root, join(base, method.name), global && base)
      const id = method.name === 'truss' ? 'main' : catalog.find(item => item.dir === method.name).id
      return [...resourcePlan(target, id), primary]
    })
  })
}

function apply(root, plan) {
  mkdirSync(root, { recursive: true })
  const release = lockfile.lockSync(root, { lockfilePath: join(root, '.truss-hosts.lock') })
  try {
    const files = plan()
    const conflicts = files.filter(file => file.status === 'conflict' ||
      (root !== sourceRoot && file.status !== 'current' && within(skillsRoot, file.path)))
    if (conflicts.length) {
      throw new Error(`入口冲突，本次未写入。请核对受管标记或移走定制入口，切换安装方式前先移走原技能目录：${conflicts.map(file => file.path).join(', ')}`)
    }
    const moved = new Set()
    for (const { from, path } of files) {
      if (!from || moved.has(from)) continue
      renameSync(from, path)
      moved.add(from)
    }
    return files.map(({ path, status, content, link, linkType = 'dir', from }) => {
      if (from) return { path, from, status: 'renamed' }
      if (status === 'current') return { path, status }
      if (status === 'obsolete') {
        unlinkSync(path)
        return { path, status: 'removed' }
      }
      mkdirSync(dirname(path), { recursive: true })
      if (link) symlinkSync(link, path, linkType)
      else writeFileAtomic.sync(path, content)
      return { path, status: status === 'missing' ? 'created' : 'updated' }
    })
  } finally {
    release()
  }
}

export function shouldPromptSkills(root, options = {}) {
  if (options.skills !== undefined) return false
  return Boolean(options.global) || resolve(root) !== sourceRoot
}

export async function promptSkills({ root, host, global = false, input = process.stdin, output = process.stderr } = {}) {
  const target = global ? os.homedir() : resolve(root)
  const names = selectHosts(target, host, global)
  const installed = names.some(name => hasSkills(target, name, global) || (!global && hasGlobalMain(name)))
  const initialValues = catalog.filter(item => !installed || names.every(name =>
    existsSync(join(skillFolder(target, name, global), item.dir, 'SKILL.md'))
  )).map(item => item.id)
  const options = catalog.map(item => {
    const hint = item.description.split(/[。；;\n]/)[0].trim()
    return {
      value: item.id,
      label: item.id,
      hint: hint.length > 36 ? hint.slice(0, 35) + '…' : hint,
    }
  })
  const picked = await multiselect({
    message: global
      ? '选择要全局安装的技能（方向键移动，空格切换，回车确认）'
      : '选择要安装到本项目的技能（方向键移动，空格切换，回车确认，全部取消仅初始化项目配置）',
    options,
    initialValues,
    required: global,
    input,
    output,
  })
  if (isCancel(picked)) {
    fail('CANCELLED', '已取消初始化', '重新运行 truss init 或通过 --skills 指定技能')
  }
  return picked.length ? picked.map(id => 'id:' + id).join(',') : 'none'
}

function ids(entries) {
  return catalog.filter(skill => entries.some(entry => entry.status !== 'external' && entry.id === skill.dir)).map(skill => skill.id)
}

export function inspectSkills(root, host) {
  return entries(root, selectHosts(root, host), {}, 'install')
    .map(({ path, status }) => ({ path, status }))
}

export function init(root, options = {}) {
  const isGlobal = Boolean(options.global)
  const target = isGlobal ? os.homedir() : resolve(root)
  const isSource = !isGlobal && target === sourceRoot
  const explicitSkills = options.skills !== undefined
  const skipSkills = options.skills?.trim() === 'none'
  if (isGlobal && skipSkills) {
    fail('SKILL', 'none', '全局初始化至少需要选择一个技能，去掉 --skills none 或指定要安装的技能')
  }
  selectSkills(options.skills)
  let names = selectHosts(target, options.host, isGlobal)

  if (isGlobal) {
    let skills
    const files = apply(target, () => {
      if (options.host === undefined && !explicitSkills) {
        const installed = names.filter(name => hasSkills(target, name, true))
        if (installed.length) names = installed
      }
      const native = entries(target, names, options, 'install').filter(entry => entry.status !== 'external')
      skills = ids(native)
      return native
    })
    return { hosts: names, skills, files }
  }

  let schema
  let skills = []
  const skippedGlobal = []
  const files = apply(target, () => {
    if (options.host === undefined && !explicitSkills) {
      const installed = names.filter(name => hasSkills(target, name, false))
      if (installed.length) names = installed
    }
    const setup = isSource ? { schema: undefined, files: [] } : initSchemas(target)
    schema = setup.schema
    const guidePlan = guides(target, names, isSource, options.host === undefined, !isSource && Boolean(options.link))
    const plan = [...guidePlan, ...setup.files]
    if (!skipSkills) {
      const skillHosts = explicitSkills || isSource || Boolean(options.link)
        ? names
        : names.filter(name => {
            if (hasSkills(target, name, false)) return true
            if (hasGlobalMain(name)) {
              skippedGlobal.push(name)
              return false
            }
            return true
          })
      if (skillHosts.length) {
        const native = entries(target, skillHosts, options, 'install').filter(entry => entry.status !== 'external')
        skills = ids(native)
        plan.push(...native)
        if (!isSource && existsSync(join(target, '.git'))) plan.push(skillIgnore(target, skillHosts, ['truss', ...skills.map(skillDir)]))
      }
    }
    return plan
  })
  return {
    hosts: names,
    skills,
    ...(schema !== undefined ? { schema } : {}),
    ...(skippedGlobal.length ? { skippedGlobalSkills: skippedGlobal } : {}),
    files,
  }
}

export function doctor(root, options = {}) {
  const target = options.global ? os.homedir() : resolve(root)
  const names = selectHosts(target, options.host, options.global)
  const files = options.global ? [] : guides(target, names, target === sourceRoot, options.host === undefined)
  const native = entries(target, names, options, 'doctor')
  files.push(...native)
  const handoffs = []
  for (const host of names) {
    const folder = skillFolder(target, host, options.global)
    const linked = native.some(item => item.host === host && item.id === 'truss' && item.link)
    for (const { id } of selectSkills(options.skills)) {
      const dir = join(folder, skillDir(id))
      const entry = native.find(item => item.host === host && item.id === skillDir(id))
      const needsRepair = linked ? entry?.status !== 'current' : entry && entry.status !== 'external' && native.some(item =>
        within(targetPath(dir), item.path) && item.status !== 'current')
      if (entry && !needsRepair) continue
      if (!entry && !options.global && hasGlobalSkill(host, id)) continue
      const command = ['truss', 'init', '--host', host, '--skills', 'id:' + id]
      if (linked) command.push('--link')
      if (options.global) command.push('--global')
      else command.push('--root', target)
      handoffs.push({ host, id, status: entry?.status === 'current' ? 'resources' : entry?.status ?? 'missing', command })
    }
  }
  const runtime = environment(target)
  return {
    handoffs,
    ok: files.every(file => ['current','external'].includes(file.status)) && runtime.every(check => !check.required || check.ok),
    hosts: names,
    skills: ids(native.filter(entry => !entry.link || entry.status === 'current')),
    files: files.map(({ path, status }) => ({ path, status })),
    environment: runtime,
  }
}
