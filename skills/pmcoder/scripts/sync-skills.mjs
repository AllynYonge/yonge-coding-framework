import { spawnSync } from 'node:child_process'
import { existsSync, globSync, lstatSync, mkdirSync, readlinkSync, symlinkSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { inspectSkills, install } from '../../../lib/hosts.mjs'
import { catalog, sharedAssets, skillsRoot } from '../../../lib/skills.mjs'

const root = dirname(skillsRoot)

function sync(check) {
  const errors = []
  const changes = []
  const links = [
    ['AGENTS.md', 'CLAUDE.md'],
    ['.claude/CLAUDE.md', '../CLAUDE.md'],
    ['.agents/skills/project-context', '../../skills/project-context'],
    ['.claude/skills/project-context', '../../skills/project-context'],
  ]
  for (const { id, file } of [{ id: 'main', file: 'pmcoder/SKILL.md' }, ...catalog]) {
    for (const [asset, source] of sharedAssets(id)) {
      const path = join(skillsRoot, dirname(file), asset)
      links.push([relative(root, path), relative(dirname(path), source)])
    }
  }
  for (const [name, target] of links) {
    const path = join(root, name)
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (!info && !check) {
      mkdirSync(dirname(path), { recursive: true })
      symlinkSync(target, path)
      changes.push({ path, status: 'created' })
    } else if (!info?.isSymbolicLink() || readlinkSync(path) !== target || !existsSync(path)) {
      errors.push({ code: 'LINK', path, fix: '核对链接目标 ' + target })
    }
  }
  const hosts = ['codex', 'claude']
  const files = hosts.flatMap(host => inspectSkills(root, host))
  for (const { path, status } of files) {
    if (status === 'conflict' || (check && status !== 'current')) {
      errors.push({ code: 'SKILL_ENTRY', path, status, fix: '核对定制内容并重新同步' })
    }
  }
  if (!check && !errors.length) {
    for (const host of hosts) changes.push(...install(root, { host }).files.filter(file => file.status !== 'current'))
  }
  return { ok: !errors.length, step: 'sync-skills', mode: check ? 'check' : 'sync', skillsCount: catalog.length + 1, changes, errors }
}

function runTests() {
  const commands = [
    ...globSync('skills/*/scripts/*.test.mjs', { cwd: root }).sort()
      .map(file => [file, process.execPath, '--test', file]),
    ['project-context-config', 'bun', 'test', 'skills/project-context/scripts/lib/skill-config.test.ts'],
    ['pmcoder-poc', 'uv', 'run', '--with', 'pyyaml', '--with', 'python-dotenv', '--with', 'python-frontmatter', '--with', 'markdown-it-py', 'python', '-m', 'unittest', 'discover', '-s', 'skills/pmcoder-poc/tests'],
    ['check-specs', process.execPath, 'bin/pmcoder.mjs', 'tool', 'main', 'check-specs'],
  ]
  const suites = []
  const errors = []
  for (const [name, command, ...args] of commands) {
    const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' })
    if (result.error) throw result.error
    suites.push({ name, exit: result.status })
    if (result.status !== 0) errors.push({ name, output: (result.stderr || result.stdout).slice(-2000) })
  }
  const checked = sync(true)
  suites.push({ name: 'sync-skills-check', exit: checked.ok ? 0 : 1 })
  errors.push(...checked.errors)
  return { ok: !errors.length, step: 'test-framework', suites, errors }
}

const { values } = parseArgs({ options: { check: { type: 'boolean' }, test: { type: 'boolean' } } })
const result = values.test ? runTests() : sync(values.check)
console.log(JSON.stringify(result))
if (!result.ok) process.exitCode = 1
