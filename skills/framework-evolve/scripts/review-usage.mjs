import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import frontMatter from 'front-matter'
import { projectGuide } from '../../../lib/guide.mjs'

// 技能名来自仓库 skills/ 下含 SKILL.md 的目录，NAMES 由 patterns() 填入。
const SKILL_NAME_SOURCE = '(?<![a-z0-9-])(NAMES)(?![a-z0-9-])'
const SKILL_PATH_SOURCE = '(?:^|[\\s"\'`(/])(?:\\.agents|\\.claude|\\.pi|skills)\\/(?:skills\\/)?(NAMES)\\/(SKILL\\.md|references\\/[^\\s"\'`)]+|patterns\\/[^\\s"\'`)]+|templates\\/[^\\s"\'`)]+)'
const SKILL_SLASH_SOURCE = '(?:^|\\s)(?:\\/(?:skill:)?|\\$)(NAMES)(?![a-z0-9-])'
const TRUSS_CLI_RE = /(?:^|[\s;&|`"'(])(?:truss|node\s+(?:[^\s]*\/)?bin\/truss\.mjs)\s+(init|doctor|context|change|impact|check|tool)\b/g
const FRICTION_USER_RE = /(不对|错了|不是这个|不要这样|别这样|重新来|太啰嗦|不用这么复杂|回滚|撤销|搞错了|停一下|(?:复核|审查|评审|验收|测试).{0,30}(?:发现|未通过|失败|遗漏)|请.{0,12}(?:修复|返工)|wrong|revert|too verbose|stop doing|review found)/i
const NON_ZERO_EXIT_RE = /(?:exit code|exited with code|Exit code)[:\s]+([1-9]\d*)/i

function countLines(filePath) {
  if (!existsSync(filePath)) return 0
  const text = readFileSync(filePath, 'utf8')
  if (!text) return 0
  return text.split(/\r?\n/).length
}

function localDate(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

function gitDirectory(cwd) {
  if (!cwd || !existsSync(cwd)) return null
  try {
    return execFileSync('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

function repository(cwd, root, common) {
  if (!cwd) return null
  const dir = resolve(cwd)
  if (dir === root) return root
  const git = gitDirectory(dir)
  if (git) return git === common ? root : git
  // 已清理的 Herdr 工作树只在保留完整仓库路径结构时归入源码仓。
  const parent = dirname(dir)
  if (!existsSync(dir) && basename(parent) === basename(root) &&
      basename(dirname(parent)) === 'worktrees' && basename(dirname(dirname(parent))) === '.herdr') return root
  return dir
}

function walkFiles(dir, predicate) {
  const out = []
  if (!existsSync(dir)) return out
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '__pycache__') continue
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.isFile() && (!predicate || predicate(full, entry.name))) {
        out.push(full)
      }
    }
  }
  return out
}

function gitLastModified(repoRoot, relPath) {
  try {
    const out = execFileSync('git', ['-C', repoRoot, 'log', '-1', '--format=%cs', '--', relPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return out || null
  } catch {
    return null
  }
}

function skillNames(repoRoot) {
  const skillsDir = join(repoRoot, 'skills')
  if (!existsSync(skillsDir)) return []
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(skillsDir, entry.name, 'SKILL.md')))
    .map(entry => entry.name)
    .sort()
}

const patternCache = new Map()

function patterns(repoRoot) {
  const key = resolve(repoRoot)
  if (!patternCache.has(key)) {
    // 长名优先，避免短名先匹配到长名的一部分。
    const names = skillNames(key).toSorted((a, b) => b.length - a.length)
    const list = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)'
    const build = source => new RegExp(source.replace('NAMES', () => list), 'g')
    patternCache.set(key, { names: new Set(names), name: build(SKILL_NAME_SOURCE), path: build(SKILL_PATH_SOURCE), slash: build(SKILL_SLASH_SOURCE) })
  }
  return patternCache.get(key)
}

export function auditSkills(repoRoot) {
  const skillsDir = join(repoRoot, 'skills')
  if (!existsSync(skillsDir)) return []
  const dirs = skillNames(repoRoot)

  return dirs.map(name => {
    const dir = join(skillsDir, name)
    const entryFile = join(dir, 'SKILL.md')
    const { attributes } = frontMatter(readFileSync(entryFile, 'utf8'))
    const entryLines = countLines(entryFile)
    const alwaysLoadedLines = name === 'truss' ? projectGuide(repoRoot).text.split('\n').length : 0
    const docFiles = walkFiles(dir, (full, fileName) => {
      if (full === entryFile) return false
      if (!fileName.endsWith('.md')) return false
      const rel = relative(dir, full)
      return rel.startsWith('references/') || rel.startsWith('patterns/') || rel.startsWith('templates/')
    })
    const docLines = docFiles.reduce((sum, f) => sum + countLines(f), 0)
    return {
      name,
      distributable: name === 'truss' || attributes.metadata?.domain !== undefined,
      entryLines,
      alwaysLoadedLines,
      docFiles: docFiles.length,
      docLines,
      totalLines: entryLines + docLines,
      lastModified: gitLastModified(repoRoot, join('skills', name)),
    }
  })
}

export function parseRecords(recordsPath, todayStr) {
  const empty = { exists: false, trials: [], watch: [], adoptedCount: 0, rejectedCount: 0 }
  if (!existsSync(recordsPath)) return empty
  const lines = readFileSync(recordsPath, 'utf8').split(/\r?\n/)
  let section = ''
  const trials = []
  const watch = []
  let adoptedCount = 0
  let rejectedCount = 0
  let current = null

  const flush = () => {
    if (!current) return
    if (current.section === 'trial') {
      const dueDate = current.dueDate || null
      let status = 'active'
      if (!dueDate) status = 'missing_due_date'
      else if (dueDate <= todayStr) status = 'overdue'
      else {
        const diffDays = Math.ceil((Date.parse(dueDate) - Date.parse(todayStr)) / 86400000)
        if (diffDays <= 3) status = 'due_soon'
      }
      trials.push({ id: current.id, title: current.title, startDate: current.startDate, dueDate, status, metric: current.metric, rollback: current.rollback })
    } else if (current.section === 'watch') {
      watch.push({
        id: current.id,
        title: current.title,
        seen: current.seen ?? 1,
        readyToPromote: (current.seen ?? 1) >= 2,
      })
    }
    current = null
  }

  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush()
      const heading = line.slice(3).trim()
      if (heading.startsWith('试用中')) section = 'trial'
      else if (heading.startsWith('观察中')) section = 'watch'
      else if (heading.startsWith('已正式采纳')) section = 'adopted'
      else if (heading.startsWith('已拒绝')) section = 'rejected'
      else section = ''
      continue
    }
    const itemMatch = line.match(/^-\s+\*\*\[(EV-\d+)\]\s+(.+?)\*\*(.*)$/)
    if (itemMatch) {
      flush()
      const [, id, title, tail] = itemMatch
      if (section === 'adopted') {
        adoptedCount++
      } else if (section === 'rejected') {
        rejectedCount++
      } else if (section === 'trial' || section === 'watch') {
        const seenMatch = tail.match(/Seen\s+(\d+)[×x]?/i)
        current = {
          section,
          id,
          title: title.trim(),
          seen: seenMatch ? Number(seenMatch[1]) : 1,
          startDate: null,
          dueDate: null,
          metric: null,
          rollback: '',
        }
      }
      continue
    }
    if (current && section === 'trial') {
      const start = line.match(/实施日期[：:]\s*(\d{4}-\d{2}-\d{2})/)
      if (start) current.startDate = start[1]
      const due = line.match(/到期日期[：:]\s*(\d{4}-\d{2}-\d{2})/)
      if (due) current.dueDate = due[1]
      const metric = line.match(/^\s*-\s+观察指标[：:]\s*(\S.*)$/)
      if (metric) current.metric = metric[1].trim()
      const rb = line.match(/回退条件[：:]\s*(.+)$/)
      if (rb) current.rollback = rb[1].trim()
    }
  }
  flush()
  return { exists: true, trials, watch, adoptedCount, rejectedCount }
}

function extractTextFromContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const item of content) {
    if (typeof item === 'string') parts.push(item)
    else if (item && typeof item === 'object' && typeof item.text === 'string') parts.push(item.text)
  }
  return parts.join('\n')
}

function recordEdit(path, result) {
  const review = result.currentReview
  if (!review || !path) return
  review.edited = true
  if (/truss\/(?:changes|specs)\/.*\.(?:md|html|yaml)$/.test(path) && !review.artifacts.includes(path)) review.artifacts.push(path)
}

function recordAssistant(text, result) {
  if (/(?:已完成|已实现|验收通过|全部通过|已交付|publishable|\bcompleted\b)/i.test(text)) result.delivery = result.line
}

function recordOutput(output, result) {
  if (!result.check) return
  const text = extractTextFromContent(output).replaceAll('\\"', '"').replaceAll('\\n', '\n')
  if (!/["']?executed["']?\s*:\s*\[/.test(text)) return
  if (/["']?executed["']?\s*:\s*\[[^\]]*["']npm:test["']/.test(text)) {
    result.duplicateChecks.push({ ...result.check, receipt: result.line })
  }
  result.check = null
}

function recordArchiveReads(text, result) {
  for (const [, change] of text.matchAll(/truss\/changes\/archive\/\d{4}-\d\d-\d\d-([\w.-]+)\/[\w./-]+/g)) {
    if (result.changes.some(item => item.action === 'archive' && item.change === change)) continue
    result.changes.push({ action: 'archive', change, line: result.line, time: result.time })
  }
}

function recordCommandSignals(commandText, result, skills) {
  if (!commandText || typeof commandText !== 'string') return
  for (const [, file] of commandText.matchAll(/\*\*\* (?:Update|Add|Delete) File: ([^\r\n]+)/g)) recordEdit(file.trim(), result)
  commandText = commandText.replace(/\*\*\* Begin Patch[\s\S]*?\*\*\* End Patch/g, '')
  if (/\b(?:cat|head|tail|read|readFileSync)\b/.test(commandText)) recordArchiveReads(commandText, result)
  // 排除进程检索和定向测试，保留带环境变量与输出重定向的完整命令。
  const commands = commandText.replace(/\b(?:grep|rg)\b[^\n;]*/g, '')
  if (/(?:^|[;&\n"'\x60])\s*(?:\w+=\S+\s+)*npm\s+test(?=\s*(?:$|[;&|"'<>\\\x60\n]|\d?>))/.test(commands)) result.test = result.line
  for (const m of commandText.matchAll(TRUSS_CLI_RE)) {
    const cmd = m[1]
    result.cliCommands.set(cmd, (result.cliCommands.get(cmd) ?? 0) + 1)
    const args = commandText.slice(m.index + m[0].length).split(/[\r\n;&|\x60'"]/)[0]
    if (cmd === 'check' && /(?:^|\s)--run\b/.test(args) && result.test) {
      result.check = { test: result.test, check: result.line }
      result.test = null
    }
    const change = cmd === 'change' && args.match(/^\s+(create|show)\s+([\w.-]+)/)
    if (change) result.changes.push({ action: change[1], change: change[2], line: result.line, time: result.time })
  }
  for (const m of commandText.matchAll(skills.path)) {
    result.skillsTriggered.add(m[1])
  }
  // 完整技能名的花括号展开，如 skills/{hard-right-thing,faster-100x}/SKILL.md
  for (const m of commandText.matchAll(/skills\/\{([^}]+)\}\/(?:SKILL\.md|references|patterns|templates)/g)) {
    for (const part of m[1].split(',').map(item => item.trim()).filter(Boolean)) {
      if (skills.names.has(part)) result.skillsTriggered.add(part)
    }
  }
  // Support shell brace expansion like: cat skills/truss{,-engineering,-poc}/SKILL.md
  const braceMatch = commandText.matchAll(/skills\/truss\{([^}]+)\}\/SKILL\.md/g)
  for (const m of braceMatch) {
    for (const part of m[1].split(',')) {
      const trimmed = part.trim()
      if (trimmed === '') result.skillsTriggered.add('truss')
      else if (trimmed.startsWith('-')) result.skillsTriggered.add('truss' + trimmed)
    }
  }
  const braceSubMatch = commandText.matchAll(/skills\/truss-\{([^}]+)\}\/(?:SKILL\.md|references)/g)
  for (const m of braceSubMatch) {
    for (const part of m[1].split(',')) {
      const trimmed = part.trim()
      if (trimmed) result.skillsTriggered.add('truss-' + trimmed)
    }
  }
}

function recordReadPath(filePath, result, skills) {
  if (!filePath || typeof filePath !== 'string') return
  const normalized = filePath.replaceAll('\\', '/')
  recordArchiveReads(normalized, result)
  for (const m of normalized.matchAll(skills.path)) {
    result.skillsTriggered.add(m[1])
  }
}

function recordUserText(text, result, skills) {
  if (!text || typeof text !== 'string') return
  if (/^(?:# AGENTS\.md|<environment_context|<skill>|<system-reminder>|<permissions)/.test(text.trimStart())) return
  for (const m of text.matchAll(skills.slash)) {
    result.skillsTriggered.add(m[1])
  }
  result.test = result.check = result.currentReview = null
  const trimmed = text.trim().replace(/\s+/g, ' ')
  const index = trimmed.search(FRICTION_USER_RE)
  if (index >= 0 && (result.delivery || trimmed.length <= 240 || /复核发现|审查发现|评审发现|review found/i.test(trimmed))) {
    const start = Math.max(0, index - 20)
    result.userCorrections.push(trimmed.slice(start, start + 100))
    if (result.delivery) {
      result.currentReview = { delivery: result.delivery, feedback: result.line, edited: false, artifacts: [] }
      result.rework.push(result.currentReview)
    }
  }
  result.delivery = null
}

function parseToolArgs(raw) {
  if (raw && typeof raw === 'object') return raw
  if (typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : { raw }
  } catch {
    return { raw }
  }
}

function inferProjectName(cwd, filePath, host) {
  if (cwd) return basename(cwd) || cwd
  if (host === 'claude') {
    const dirName = basename(resolve(filePath, '..'))
    const segments = dirName.split('-').filter(Boolean)
    return segments.slice(-2).join('-') || dirName
  }
  return 'unknown'
}

export function parseSessionFile(host, filePath, repoRoot, window) {
  const result = {
    host,
    file: filePath,
    cwd: null,
    timestamp: null,
    skillsTriggered: new Set(),
    cliCommands: new Map(),
    toolErrors: 0,
    userCorrections: [],
    duplicateChecks: [],
    rework: [],
    changes: [],
    subagent: filePath.includes('/subagents/'),
  }

  const skillPatterns = patterns(repoRoot)

  let content
  try {
    content = readFileSync(filePath, 'utf8')
  } catch {
    return null
  }

  const lines = content.split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue
    let obj
    try {
      obj = JSON.parse(line)
    } catch {
      continue
    }
    if (host === 'codex' && obj.type === 'session_meta') {
      result.cwd = obj.payload?.cwd
      result.subagent ||= Boolean(obj.payload?.source?.subagent)
    }
    if (host === 'claude' || (host === 'pi' && obj.type === 'session')) result.cwd ||= obj.cwd
    // 无时间戳的连续工具结果沿用上一条消息时间，跨日仍保留会话身份。
    if (obj.timestamp) result.time = Date.parse(obj.timestamp)
    if (window && !(result.time >= window.start && result.time < window.end)) continue
    if (Number.isFinite(result.time)) result.timestamp ||= new Date(result.time).toISOString()
    result.line = index + 1

    if (host === 'claude') {
      if (obj.type === 'assistant' && Array.isArray(obj.message?.content)) {
        recordAssistant(extractTextFromContent(obj.message.content), result)
        for (const item of obj.message.content) {
          if (item?.type !== 'tool_use') continue
          const name = String(item.name || '')
          const input = item.input || {}
          if (name === 'Skill' && typeof input.skill === 'string') {
            for (const m of input.skill.matchAll(skillPatterns.name)) result.skillsTriggered.add(m[1])
          } else if (name === 'Read' || name === 'read') {
            recordReadPath(input.file_path || input.path, result, skillPatterns)
          } else if (name === 'Bash' || name === 'bash') {
            recordCommandSignals(input.command, result, skillPatterns)
          } else if (/^(?:Edit|Write|MultiEdit)$/i.test(name)) {
            recordEdit(input.file_path, result)
          }
        }
      } else if (obj.type === 'user') {
        const msgContent = obj.message?.content
        if (typeof msgContent === 'string') {
          recordUserText(msgContent, result, skillPatterns)
        } else if (Array.isArray(msgContent)) {
          for (const item of msgContent) {
            if (item?.type === 'tool_result') {
              if (item.is_error === true) result.toolErrors++
              recordOutput(item.content, result)
            } else if (item?.type === 'text') {
              recordUserText(item.text, result, skillPatterns)
            }
          }
        }
      }
    } else if (host === 'codex') {
      if (obj.type === 'response_item' && obj.payload) {
        const pl = obj.payload
        if (pl.type === 'function_call' || pl.type === 'custom_tool_call') {
          const name = String(pl.name || '')
          const rawInput = pl.arguments ?? pl.input ?? ''
          const args = parseToolArgs(rawInput)
          if (name === 'Skill' && typeof args.skill === 'string') {
            for (const m of args.skill.matchAll(skillPatterns.name)) result.skillsTriggered.add(m[1])
          } else if (args.file_path || args.path) {
            recordReadPath(args.file_path || args.path, result, skillPatterns)
          }
          if (name === 'apply_patch') recordCommandSignals(rawInput, result, skillPatterns)
          else recordCommandSignals(args.command ?? args.cmd ?? (name === 'exec' ? args.raw : null), result, skillPatterns)
        } else if (pl.type === 'function_call_output' || pl.type === 'custom_tool_call_output') {
          const outText = typeof pl.output === 'string' ? pl.output : extractTextFromContent(pl.output)
          if (NON_ZERO_EXIT_RE.test(outText)) result.toolErrors++
          recordOutput(outText, result)
        } else if (pl.type === 'message' && pl.role === 'assistant' && pl.phase !== 'commentary') {
          recordAssistant(extractTextFromContent(pl.content), result)
        } else if (pl.type === 'message' && pl.role === 'user') {
          recordUserText(extractTextFromContent(pl.content), result, skillPatterns)
        }
      }
    } else if (host === 'pi') {
      if (obj.type === 'message' && obj.message) {
        const msg = obj.message
        if (msg.role === 'assistant' && Array.isArray(msg.content)) {
          recordAssistant(extractTextFromContent(msg.content), result)
          for (const item of msg.content) {
            if (item?.type !== 'toolCall' && item?.type !== 'tool_use') continue
            const name = String(item.name || '').toLowerCase()
            const args = parseToolArgs(item.arguments ?? item.input)
            if (name === 'read') recordReadPath(args.path || args.file_path, result, skillPatterns)
            else if (name === 'bash' || name === 'codemode') recordCommandSignals(args.command ?? args.code, result, skillPatterns)
            else if (name === 'edit' || name === 'write') recordEdit(args.path, result)
            else if (name === 'skill' && typeof args.skill === 'string') {
              for (const m of args.skill.matchAll(skillPatterns.name)) result.skillsTriggered.add(m[1])
            }
          }
        } else if (msg.role === 'toolResult') {
          if (msg.isError === true) result.toolErrors++
          recordOutput(msg.content, result)
        } else if (msg.role === 'user') {
          recordUserText(extractTextFromContent(msg.content), result, skillPatterns)
        }
      }
    }
  }

  const normalizedRepo = resolve(repoRoot)
  const touchedTruss = result.skillsTriggered.size > 0 || result.cliCommands.size > 0 || result.changes.length > 0
  const repo = touchedTruss && repository(result.cwd, normalizedRepo, window?.common ?? gitDirectory(normalizedRepo))
  const isSelfRepo = result.cwd ? repo === normalizedRepo : filePath.includes(basename(normalizedRepo))
  const project = inferProjectName(result.cwd, filePath, host)

  return {
    host,
    file: filePath,
    project,
    isSelfRepo,
    touchedTruss,
    repo,
    subagent: result.subagent,
    duplicateChecks: result.duplicateChecks,
    rework: result.rework.filter(item => item.edited),
    changes: result.changes,
    timestamp: result.timestamp,
    skillsTriggered: [...result.skillsTriggered].sort(),
    cliCommands: Object.fromEntries(result.cliCommands),
    toolErrors: result.toolErrors,
    userCorrections: result.userCorrections.slice(0, 3),
  }
}

export function generateReport(options = {}) {
  const repoRoot = resolve(options.repoRoot || resolve(import.meta.dirname, '../../..'))
  const days = Number(options.days ?? 30)
  const todayStr = options.today ?? localDate(new Date())
  const date = new Date(todayStr + 'T00:00:00')
  if (!Number.isSafeInteger(days) || days < 1 || localDate(date) !== todayStr) {
    throw new Error('请使用正整数 --days 和本地日期 --today YYYY-MM-DD')
  }
  const end = date.setDate(date.getDate() + 1)
  const start = date.setDate(date.getDate() - days)
  const window = { start, end, common: gitDirectory(repoRoot) }
  const hosts = options.hosts || ['claude', 'codex', 'pi']
  const hostDirs = {
    claude: options.claudeDir || join(homedir(), '.claude', 'projects'),
    codex: options.codexDir || join(homedir(), '.codex', 'sessions'),
    pi: options.piDir || join(homedir(), '.pi', 'agent', 'sessions'),
  }

  const skills = auditSkills(repoRoot)
  const records = parseRecords(join(repoRoot, 'truss/evolution/records.md'), todayStr)

  const scannedFiles = { claude: 0, codex: 0, pi: 0 }
  const trussSessions = { downstream: 0, selfRepo: 0 }
  const downstreamSkillHits = new Map(skills.map(s => [s.name, 0]))
  const selfSkillHits = new Map(skills.map(s => [s.name, 0]))
  const cliHits = new Map()
  const frictionSamples = []
  const workflow = { duplicateChecks: [], rework: [], continuations: [] }
  const changeEvents = []
  let subagentSessions = 0

  for (const host of hosts) {
    const rootDir = hostDirs[host]
    if (!rootDir || !existsSync(rootDir)) continue
    const files = walkFiles(rootDir, (_, name) => name.endsWith('.jsonl'))
    for (const file of files) {
      if (options.excludeSession && basename(file, '.jsonl').endsWith(options.excludeSession)) continue
      const parsed = parseSessionFile(host, file, repoRoot, window)
      if (!parsed?.timestamp) continue
      scannedFiles[host]++
      if (!parsed.touchedTruss) continue
      if (parsed.subagent) {
        subagentSessions++
        continue
      }
      const source = { host, file, project: parsed.project, isSelfRepo: parsed.isSelfRepo }
      for (const key of ['duplicateChecks', 'rework']) {
        for (const item of parsed[key]) workflow[key].push({ ...source, ...item })
      }
      if (parsed.repo) {
        for (const item of parsed.changes) changeEvents.push({ ...source, repo: parsed.repo, ...item })
      }
      if (parsed.isSelfRepo) trussSessions.selfRepo++
      else trussSessions.downstream++

      const targetMap = parsed.isSelfRepo ? selfSkillHits : downstreamSkillHits
      for (const skill of parsed.skillsTriggered) {
        targetMap.set(skill, (targetMap.get(skill) ?? 0) + 1)
      }
      for (const [cmd, count] of Object.entries(parsed.cliCommands)) {
        cliHits.set(cmd, (cliHits.get(cmd) ?? 0) + count)
      }
      if (parsed.toolErrors >= 2 || parsed.userCorrections.length > 0) {
        frictionSamples.push({
          isSelfRepo: parsed.isSelfRepo,
          host: parsed.host,
          project: parsed.project,
          skills: parsed.skillsTriggered,
          cliCommands: parsed.cliCommands,
          toolErrors: parsed.toolErrors,
          userCorrections: parsed.userCorrections,
          file: parsed.file,
        })
      }
    }
  }

  const prior = new Map()
  for (const event of changeEvents.sort((a, b) => a.time - b.time)) {
    const key = join(event.repo, event.change)
    const previous = prior.get(key)
    if (event.action !== 'create' && previous && previous.file !== event.file) {
      workflow.continuations.push({ ...event, previous: previous.file, previousLine: previous.line })
    }
    if (event.action !== 'archive') prior.set(key, event)
  }
  frictionSamples.sort((a, b) => (b.userCorrections.length * 3 + b.toolErrors) - (a.userCorrections.length * 3 + a.toolErrors))

  const skillRows = skills.map(s => ({
    ...s,
    downstreamHits: downstreamSkillHits.get(s.name) ?? 0,
    selfRepoHits: selfSkillHits.get(s.name) ?? 0,
  }))

  const cleanupCandidates = skillRows
    .filter(s => trussSessions.downstream > 0 && s.distributable && s.downstreamHits === 0 && s.totalLines >= 150)
    .sort((a, b) => b.totalLines - a.totalLines)

  const overdueTrials = records.trials.filter(t => t.status === 'overdue' || t.status === 'missing_due_date')
  const readyWatch = records.watch.filter(w => w.readyToPromote)

  return {
    generatedAt: todayStr,
    from: localDate(date),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    windowDays: days,
    scannedFiles,
    trussSessions,
    subagentSessions,
    workflow,
    alwaysLoadedLines: skillRows.find(s => s.name === 'truss')?.alwaysLoadedLines ?? 0,
    skills: skillRows,
    cliHits: Object.fromEntries([...cliHits.entries()].sort((a, b) => b[1] - a[1])),
    cleanupCandidates,
    records: {
      ...records,
      overdueTrials,
      readyWatch,
    },
    frictionSamples: frictionSamples.slice(0, 8),
  }
}

export function formatMarkdown(report) {
  const lines = []
  lines.push(`# Truss 使用与清理简报（近 ${report.windowDays} 天，截至 ${report.generatedAt}）`)
  lines.push('')
  lines.push('## 1. 扫描概览')
  lines.push(`- 已扫描本地日志：Claude ${report.scannedFiles.claude} 个、Codex ${report.scannedFiles.codex} 个、Pi ${report.scannedFiles.pi} 个`)
  lines.push(`- 按 ${report.timeZone} 的消息时间统计，自 ${report.from} 起。业务项目 ${report.trussSessions.downstream} 条主会话，框架自身 ${report.trussSessions.selfRepo} 条主会话，另有 ${report.subagentSessions} 条子会话。`)
  lines.push(`- 常驻项目指引（宿主实际注入正文）共 **${report.alwaysLoadedLines} 行**`)
  const { duplicateChecks, rework, continuations } = report.workflow
  lines.push('', '### 工作流复查线索')
  lines.push(`- 疑似重复检查 ${duplicateChecks.length} 轮，交付后反馈并编辑 ${rework.length} 轮，其中发现产物编辑 ${rework.filter(r => r.artifacts.length).length} 轮，跨会话查询同一变更 ${continuations.length} 次。`)
  for (const r of duplicateChecks.slice(0, 5)) lines.push(`- ${r.project} · ${basename(r.file)} 第 ${r.test}、${r.check}、${r.receipt} 行，单跑测试后验收又实跑 npm:test。`)
  for (const r of rework.slice(0, 5)) lines.push(`- ${r.project} · ${basename(r.file)} 第 ${r.delivery}、${r.feedback} 行，${r.artifacts.join('、') || '未见产物编辑'}。`)
  for (const r of continuations.slice(0, 5)) lines.push(`- ${r.change} · ${basename(r.previous)}:${r.previousLine} → ${basename(r.file)}:${r.line}`)
  lines.push('按原文核实版本、独立复测要求、契约变化和实际复用。完整位置见 --format json。')
  lines.push('')

  lines.push('## 2. 改进记录到期与观察池')
  if (!report.records.exists) {
    lines.push('- 未找到 `truss/evolution/records.md`。')
  } else {
    lines.push(`- 当前条目：试用中 ${report.records.trials.length}、观察中 ${report.records.watch.length}、已正式采纳 ${report.records.adoptedCount}、已拒绝 ${report.records.rejectedCount}`)
    if (report.records.overdueTrials.length) {
      lines.push('- **到期或缺少截止日期的试用项（需处理）**：')
      for (const item of report.records.overdueTrials) {
        lines.push(`  - [${item.id}] ${item.title}（状态：${item.status}，到期：${item.dueDate || '未填'}）`)
        lines.push(`    - 观察指标：${item.metric ?? '未填'}`)
        lines.push(`    - 回退条件：${item.rollback || '未填'}`)
      }
    } else {
      lines.push('- 暂无超期试用项。')
    }
    if (report.records.readyWatch.length) {
      lines.push('- **达到纳入阈值的观察项（Seen >= 2）**：')
      for (const item of report.records.readyWatch) {
        lines.push(`  - [${item.id}] ${item.title}（Seen ${item.seen}×）`)
      }
    }
  }
  lines.push('')

  lines.push('## 3. 技能使用线索与篇幅排行（按总行数降序）')
  lines.push('| 技能 | 业务项目命中 | 框架自用命中 | SKILL.md 行数 | 资料文件/行数 | 总行数 | 最近修改 |')
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | :--- |')
  for (const s of [...report.skills].sort((a, b) => b.totalLines - a.totalLines)) {
    lines.push(`| \`${s.name}\` | ${s.downstreamHits} | ${s.selfRepoHits} | ${s.entryLines} | ${s.docFiles} / ${s.docLines} | ${s.totalLines} | ${s.lastModified || '-'} |`)
  }
  lines.push('')

  lines.push('## 4. 高篇幅低使用清理候选（业务项目 0 命中且总行数 >= 150）')
  if (!report.trussSessions.downstream) {
    lines.push('- 缺少业务项目样本，暂不评估清理候选。')
  } else if (!report.cleanupCandidates.length) {
    lines.push('- 暂无符合条件的清理候选。')
  } else {
    for (const s of report.cleanupCandidates) {
      lines.push(`- \`${s.name}\`：总行数 ${s.totalLines}（SKILL.md ${s.entryLines} 行 + ${s.docFiles} 份资料 ${s.docLines} 行），近 ${report.windowDays} 天业务项目命中 0 次`)
    }
  }
  lines.push('')

  lines.push('## 5. Truss CLI 命令文本命中（需对照工具回执）')
  const cliEntries = Object.entries(report.cliHits)
  if (!cliEntries.length) {
    lines.push('- 窗口内未检测到 `truss` CLI 命令调用。')
  } else {
    lines.push(cliEntries.map(([cmd, count]) => `- \`truss ${cmd}\`：${count} 次`).join('\n'))
  }
  lines.push('')

  lines.push('## 6. 异常与纠正抽样（供复盘排查）')
  if (!report.frictionSamples.length) {
    lines.push('- 窗口内未检出含高频报错或显式纠正的会话。')
  } else {
    for (const sample of report.frictionSamples) {
      const skillsText = sample.skills.length ? sample.skills.join(', ') : '仅 CLI'
      const corrText = sample.userCorrections.length ? `；用户纠正片段：${sample.userCorrections.map(c => `“${c}”`).join(' / ')}` : ''
      lines.push(`- [${sample.host}] 项目 \`${sample.project}\`（涉及：${skillsText}，工具报错 ${sample.toolErrors} 次${corrText}）`)
    }
  }
  return lines.join('\n')
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)
if (isMain) {
  const { values } = parseArgs({
    options: {
      days: { type: 'string', default: '30' },
      format: { type: 'string', default: 'markdown' },
      hosts: { type: 'string', default: 'claude,codex,pi' },
      repo: { type: 'string' },
      today: { type: 'string' },
      'exclude-session': { type: 'string' },
      'claude-dir': { type: 'string' },
      'codex-dir': { type: 'string' },
      'pi-dir': { type: 'string' },
    },
  })
  const report = generateReport({
    days: Number(values.days),
    hosts: values.hosts.split(',').map(s => s.trim()).filter(Boolean),
    repoRoot: values.repo,
    today: values.today,
    excludeSession: values['exclude-session'] || process.env.CODEX_THREAD_ID || process.env.CLAUDE_CODE_SESSION_ID,
    claudeDir: values['claude-dir'],
    codexDir: values['codex-dir'],
    piDir: values['pi-dir'],
  })
  if (values.format === 'json') {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(formatMarkdown(report))
  }
}
