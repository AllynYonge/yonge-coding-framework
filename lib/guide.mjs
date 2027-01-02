import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

export function projectGuide(root) {
  const agents = join(root, 'AGENTS.md')
  const path = realpathSync(existsSync(agents) ? agents : join(root, 'CLAUDE.md'))
  const text = readFileSync(path, 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^<!-- truss:(?:start|end) -->$\n?/gm, '')
    .trim()
  return { path, text }
}
