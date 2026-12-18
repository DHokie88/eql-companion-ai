// Normalization of the host's MCP call result. The verified upstream shape is
// { structuredContent: result, content: [{ type: 'text', text: summary + '\n\n' +
// JSON }] } - structuredContent WINS; the text arm is a fallback that must
// survive the summary prefix (upstream prepends a human sentence to the JSON).
// Nothing here throws: empty and malformed shapes are explicit verdicts.

export type NormalizedCallResult =
  | { status: 'payload'; text: string }
  | { status: 'empty' }
  | { status: 'malformed'; text: string }

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as UnknownRecord
}

function firstTextContent(record: UnknownRecord): string | null {
  const content: unknown = record.content
  if (!Array.isArray(content)) return null
  for (const item of content as readonly unknown[]) {
    const entry = asRecord(item)
    if (entry?.type === 'text' && typeof entry.text === 'string') return entry.text
  }
  return null
}

function stringifyPayload(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

/**
 * Upstream's text arm is `summary\n\n<json>`; a bare JSON.parse fails on the
 * summary. Try, in order: the whole text, the arm after the first blank line,
 * and the arm from the first bracket. Whichever parses becomes the payload.
 */
function jsonAttempts(text: string): string[] {
  const attempts: string[] = [text]
  const separator = text.indexOf('\n\n')
  if (separator >= 0) attempts.push(text.slice(separator + 2))
  const bracket = text.search(/[[{]/)
  if (bracket >= 0) attempts.push(text.slice(bracket))
  return attempts
}

function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  for (const attempt of jsonAttempts(text)) {
    const trimmed = attempt.trim()
    if (trimmed.length === 0) continue
    try {
      const value: unknown = JSON.parse(trimmed) as unknown
      return { ok: true, value }
    } catch {
      continue
    }
  }
  return { ok: false }
}

export function normalizeCallResult(raw: unknown): NormalizedCallResult {
  const record = asRecord(raw)
  if (record === null) return { status: 'empty' }
  const structured = record.structuredContent
  if (structured !== undefined && structured !== null) {
    return { status: 'payload', text: stringifyPayload(structured) }
  }
  const text = firstTextContent(record)
  if (text === null || text.trim().length === 0) return { status: 'empty' }
  const parsed = tryParseJson(text)
  if (parsed.ok) return { status: 'payload', text: stringifyPayload(parsed.value) }
  return { status: 'malformed', text }
}