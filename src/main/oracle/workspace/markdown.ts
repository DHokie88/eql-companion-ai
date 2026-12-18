/**
 * A note file IS its metadata: frontmatter keys are JSON-encoded scalars (so a title with a colon,
 * a quote or a newline round-trips exactly) and the body is the note text. decodeNote returns null
 * for anything this module did not write — a malformed file is skipped, never fatal.
 */
import { isWorkspaceRecord, type WorkspaceRecord } from './records'

const META_KEYS = ['kind', 'id', 'title', 'attribution', 'date', 'url'] as const

export function encodeNote(record: WorkspaceRecord): string {
  const head = META_KEYS.map(key => `${key}: ${encodeValue(record[key])}`).join('\n')
  return `---\n${head}\n---\n\n${record.text}`
}

function encodeValue(value: string | null): string {
  return value === null ? 'null' : JSON.stringify(value)
}

export function decodeNote(markdown: string): WorkspaceRecord | null {
  const lines = markdown.split('\n')
  if (lines[0] !== '---') return null
  const close = lines.indexOf('---', 1)
  if (close < 0) return null
  const meta = parseFrontmatter(lines.slice(1, close))
  if (meta === null) return null
  const candidate: unknown = { ...meta, text: joinBody(lines.slice(close + 1)) }
  return isWorkspaceRecord(candidate) ? candidate : null
}

function parseFrontmatter(lines: string[]): Record<string, unknown> | null {
  const meta: Record<string, unknown> = {}
  for (const line of lines) {
    const match = /^([a-z]+): (.+)$/.exec(line)
    if (match === null || !(META_KEYS as readonly string[]).includes(match[1])) return null
    const scalar = parseScalar(match[2])
    if (scalar === undefined) return null
    meta[match[1]] = scalar
  }
  return meta
}

/** 'null' is the null literal; anything else must be a JSON string (the only encoded scalars). */
function parseScalar(value: string): unknown {
  if (value === 'null') return null
  if (!value.startsWith('"')) return undefined
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}

// encodeNote puts exactly one blank line between the closing delimiter and the text; decode
// removes exactly that one, so a text that itself starts with a newline round-trips.
function joinBody(lines: string[]): string {
  const body = lines.join('\n')
  return body.startsWith('\n') ? body.slice(1) : body
}