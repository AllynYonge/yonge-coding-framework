import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const SKILL_NAME_RE = /\b(truss(?:-[a-z-]+)?|framework-evolve)\b/g
const SKILL_PATH_RE = /(?:^|[\s"'`(/])(?:\.agents|\.claude|\.pi|skills)\/(?:skills\/)?(truss(?:-[a-z-]+)?|framework-evolve)\/(SKILL\.md|references\/[^\s"'`)]+|patterns\/[^\s"'`)]+|templates\/[^\s"'`)]+)/g
const TRUSS_CLI_RE = /(?:^|[\s;&|`(])(?:truss|node\s+(?:[^\s]*\/)?bin\/truss\.mjs)\s+(init|doctor|context|change|impact|check|tool)\b/g
const FRICTION_USER_RE = /(不对|错了|不是这个|不要这样|别这样|重新来|太啰嗦|不用这么复杂|回滚|撤销|搞错了|停一下|wrong|revert|too verbose|stop doing)/i
const NON_ZERO_EXIT_RE = /(?:exit code|exited with code|Exit code)[:\s]+([1-9]\d*)/i

function countLines(filePath) {
  if (!existsSync(filePath)) return 0
  const text = readFileSync(filePath, 'utf8')
  if (!text) return 0
  return text.split(/\r?\n/).length
}

function countAlwaysLoadedLines(skillMdPath) {
  if (!existsSync(skillMdPath)) return 0
  const lines = readFileSync(skillMdPath, 'utf8').split(/\r?\n/)
  let bodyStart = 0
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1)
    if (end !== -1) bodyStart = end + 1
  }
  let count = 0
  for (let i = bodyStart; i < lines.length; i++) {
    if (lines[i].startsWith('## ')) break
    count++
  }
  return count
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

export function auditSkills(repoRoot) {
  const skillsDir = join(repoRoot, 'skills')
  if (!existsSync(skillsDir)) return []
  const dirs = readdirSync(skillsDir, { withFileTypes: true })
    .filter(d => d.isDirectory() && (d.name === 'truss' || d.name.startsWith('truss-') || d.name === 'framework-evolve'))
    .map(d => d.name)
    .sort()

  return dirs.map(name => {
    const dir = join(skillsDir, name)
    const entryFile = join(dir, 'SKILL.md')
    const entryLines = countLines(entryFile)
    const alwaysLoadedLines = name === 'truss' ? countAlwaysLoadedLines(entryFile) : 0
    const docFiles = walkFiles(dir, (full, fileName) => {
      if (full === entryFile) return false
      if (!fileName.endsWith('.md')) return false
      const rel = relative(dir, full)
      return rel.startsWith('references/') || rel.startsWith('patterns/') || rel.startsWith('templates/')
    })
    const docLines = docFiles.reduce((sum, f) => sum + countLines(f), 0)
    return {
      name,
      distributable: name === 'truss' || name.startsWith('truss-'),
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
      trials.push({ id: current.id, title: current.title, startDate: current.startDate || null, dueDate, status, rollback: current.rollback || '' })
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

function recordCommandSignals(commandText, result) {
  if (!commandText || typeof commandText !== 'string') return
  for (const m of commandText.matchAll(TRUSS_CLI_RE)) {
    const cmd = m[1]
    result.cliCommands.set(cmd, (result.cliCommands.get(cmd) ?? 0) + 1)
  }
  for (const m of commandText.matchAll(SKILL_PATH_RE)) {
    result.skillsTriggered.add(m[1])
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

function recordReadPath(filePath, result) {
  if (!filePath || typeof filePath !== 'string') return
  const normalized = filePath.replaceAll('\\', '/')
  for (const m of normalized.matchAll(SKILL_PATH_RE)) {
    result.skillsTriggered.add(m[1])
  }
}

function recordUserText(text, result) {
  if (!text || typeof text !== 'string') return
  const slashMatches = text.matchAll(/(?:^|\s)\/(?:skill:)?(truss(?:-[a-z-]+)?|framework-evolve)\b/g)
  for (const m of slashMatches) {
    result.skillsTriggered.add(m[1])
  }
  const trimmed = text.trim()
  if (trimmed.length > 0 && trimmed.length <= 240 && FRICTION_USER_RE.test(trimmed)) {
    result.userCorrections.push(trimmed.replace(/\s+/g, ' ').slice(0, 100))
  }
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

export function parseSessionFile(host, filePath, repoRoot) {
  const result = {
    host,
    file: filePath,
    cwd: null,
    timestamp: null,
    skillsTriggered: new Set(),
    cliCommands: new Map(),
    toolErrors: 0,
    userCorrections: [],
  }

  let content
  try {
    content = readFileSync(filePath, 'utf8')
  } catch {
    return null
  }

  const lines = content.split(/\r?\n/)
  for (const line of lines) {
    if (!line.trim()) continue
    let obj
    try {
      obj = JSON.parse(line)
    } catch {
      continue
    }
    if (!result.timestamp && typeof obj.timestamp === 'string') {
      result.timestamp = obj.timestamp
    }

    if (host === 'claude') {
      if (!result.cwd && typeof obj.cwd === 'string') result.cwd = obj.cwd
      if (obj.type === 'assistant' && Array.isArray(obj.message?.content)) {
        for (const item of obj.message.content) {
          if (item?.type !== 'tool_use') continue
          const name = String(item.name || '')
          const input = item.input || {}
          if (name === 'Skill' && typeof input.skill === 'string') {
            for (const m of input.skill.matchAll(SKILL_NAME_RE)) result.skillsTriggered.add(m[1])
          } else if (name === 'Read' || name === 'read') {
            recordReadPath(input.file_path || input.path, result)
          } else if (name === 'Bash' || name === 'bash') {
            recordCommandSignals(input.command, result)
          }
        }
      } else if (obj.type === 'user') {
        const msgContent = obj.message?.content
        if (typeof msgContent === 'string') {
          recordUserText(msgContent, result)
        } else if (Array.isArray(msgContent)) {
          for (const item of msgContent) {
            if (item?.type === 'tool_result' && item.is_error === true) {
              result.toolErrors++
            } else if (item?.type === 'text') {
              recordUserText(item.text, result)
            }
          }
        }
      }
    } else if (host === 'codex') {
      if (obj.type === 'session_meta' && typeof obj.payload?.cwd === 'string') {
        result.cwd = obj.payload.cwd
      } else if (obj.type === 'response_item' && obj.payload) {
        const pl = obj.payload
        if (pl.type === 'function_call' || pl.type === 'custom_tool_call') {
          const name = String(pl.name || '')
          const rawInput = pl.arguments ?? pl.input ?? ''
          const args = parseToolArgs(rawInput)
          if (name === 'Skill' && typeof args.skill === 'string') {
            for (const m of args.skill.matchAll(SKILL_NAME_RE)) result.skillsTriggered.add(m[1])
          } else if (args.file_path || args.path) {
            recordReadPath(args.file_path || args.path, result)
          }
          if (typeof args.command === 'string') recordCommandSignals(args.command, result)
          if (typeof args.cmd === 'string') recordCommandSignals(args.cmd, result)
          if (typeof rawInput === 'string' && (name === 'exec' || name === 'shell_command' || name === 'exec_command')) {
            recordCommandSignals(rawInput, result)
          }
        } else if (pl.type === 'function_call_output' || pl.type === 'custom_tool_call_output') {
          const outText = typeof pl.output === 'string' ? pl.output : extractTextFromContent(pl.output)
          if (NON_ZERO_EXIT_RE.test(outText)) result.toolErrors++
        } else if (pl.type === 'message' && pl.role === 'user') {
          recordUserText(extractTextFromContent(pl.content), result)
        }
      }
    } else if (host === 'pi') {
      if (obj.type === 'session' && typeof obj.cwd === 'string') {
        result.cwd = obj.cwd
      } else if (obj.type === 'message' && obj.message) {
        const msg = obj.message
        if (msg.role === 'assistant' && Array.isArray(msg.content)) {
          for (const item of msg.content) {
            if (item?.type !== 'toolCall' && item?.type !== 'tool_use') continue
            const name = String(item.name || '').toLowerCase()
            const args = parseToolArgs(item.arguments ?? item.input)
            if (name === 'read') recordReadPath(args.path || args.file_path, result)
            else if (name === 'bash') recordCommandSignals(args.command, result)
            else if (name === 'skill' && typeof args.skill === 'string') {
              for (const m of args.skill.matchAll(SKILL_NAME_RE)) result.skillsTriggered.add(m[1])
            }
          }
        } else if (msg.role === 'toolResult') {
          if (msg.isError === true) result.toolErrors++
        } else if (msg.role === 'user') {
          recordUserText(extractTextFromContent(msg.content), result)
        }
      }
    }
  }

  const normalizedRepo = resolve(repoRoot)
  const isSelfRepo = result.cwd ? resolve(result.cwd) === normalizedRepo : filePath.includes('yonge-coding-framework')
  const project = inferProjectName(result.cwd, filePath, host)
  const touchedTruss = result.skillsTriggered.size > 0 || result.cliCommands.size > 0

  return {
    host,
    file: filePath,
    project,
    isSelfRepo,
    touchedTruss,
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
  const todayStr = options.today || new Date().toISOString().slice(0, 10)
  const cutoffMs = Date.parse(todayStr + 'T23:59:59Z') - days * 86400000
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

  for (const host of hosts) {
    const rootDir = hostDirs[host]
    if (!rootDir || !existsSync(rootDir)) continue
    const files = walkFiles(rootDir, (full, name) => {
      if (!name.endsWith('.jsonl')) return false
      try {
        return statSync(full).mtimeMs >= cutoffMs
      } catch {
        return false
      }
    })
    scannedFiles[host] = files.length
    for (const file of files) {
      const parsed = parseSessionFile(host, file, repoRoot)
      if (!parsed || !parsed.touchedTruss) continue
      if (parsed.isSelfRepo) trussSessions.selfRepo++
      else trussSessions.downstream++

      const targetMap = parsed.isSelfRepo ? selfSkillHits : downstreamSkillHits
      for (const skill of parsed.skillsTriggered) {
        targetMap.set(skill, (targetMap.get(skill) ?? 0) + 1)
      }
      for (const [cmd, count] of Object.entries(parsed.cliCommands)) {
        cliHits.set(cmd, (cliHits.get(cmd) ?? 0) + count)
      }
      if (!parsed.isSelfRepo && (parsed.toolErrors >= 2 || parsed.userCorrections.length > 0)) {
        frictionSamples.push({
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

  frictionSamples.sort((a, b) => (b.userCorrections.length * 3 + b.toolErrors) - (a.userCorrections.length * 3 + a.toolErrors))

  const skillRows = skills.map(s => ({
    ...s,
    downstreamHits: downstreamSkillHits.get(s.name) ?? 0,
    selfRepoHits: selfSkillHits.get(s.name) ?? 0,
  }))

  const cleanupCandidates = skillRows
    .filter(s => s.distributable && s.downstreamHits === 0 && s.totalLines >= 150)
    .sort((a, b) => b.totalLines - a.totalLines)

  const overdueTrials = records.trials.filter(t => t.status === 'overdue' || t.status === 'missing_due_date')
  const readyWatch = records.watch.filter(w => w.readyToPromote)

  return {
    generatedAt: todayStr,
    windowDays: days,
    scannedFiles,
    trussSessions,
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
  lines.push(`- 命中 Truss 的会话：业务项目 ${report.trussSessions.downstream} 次，框架自身开发 ${report.trussSessions.selfRepo} 次`)
  lines.push(`- 常驻项目指引行数（\`skills/truss/SKILL.md\` 首个二级标题前）：**${report.alwaysLoadedLines} 行**`)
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

  lines.push('## 3. 技能真实命中与篇幅排行（按总行数降序）')
  lines.push('| 技能 | 业务项目命中 | 框架自用命中 | SKILL.md 行数 | 资料文件/行数 | 总行数 | 最近修改 |')
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | :--- |')
  for (const s of [...report.skills].sort((a, b) => b.totalLines - a.totalLines)) {
    lines.push(`| \`${s.name}\` | ${s.downstreamHits} | ${s.selfRepoHits} | ${s.entryLines} | ${s.docFiles} / ${s.docLines} | ${s.totalLines} | ${s.lastModified || '-'} |`)
  }
  lines.push('')

  lines.push('## 4. 高篇幅低使用清理候选（业务项目 0 命中且总行数 >= 150）')
  if (!report.cleanupCandidates.length) {
    lines.push('- 暂无符合条件的清理候选。')
  } else {
    for (const s of report.cleanupCandidates) {
      lines.push(`- \`${s.name}\`：总行数 ${s.totalLines}（SKILL.md ${s.entryLines} 行 + ${s.docFiles} 份资料 ${s.docLines} 行），近 ${report.windowDays} 天业务项目命中 0 次`)
    }
  }
  lines.push('')

  lines.push('## 5. Truss CLI 命令使用统计')
  const cliEntries = Object.entries(report.cliHits)
  if (!cliEntries.length) {
    lines.push('- 窗口内未检测到 `truss` CLI 命令调用。')
  } else {
    lines.push(cliEntries.map(([cmd, count]) => `- \`truss ${cmd}\`：${count} 次`).join('\n'))
  }
  lines.push('')

  lines.push('## 6. 业务项目异常与纠正抽样（供复盘排查）')
  if (!report.frictionSamples.length) {
    lines.push('- 窗口内未检出含高频报错或显式纠正的业务会话。')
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
