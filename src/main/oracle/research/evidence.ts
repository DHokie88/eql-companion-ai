/** Pure helpers for the research adapters: term shaping, stable ids, dates, bounds,
 *  relevance gating and the unknown-to-typed guards every JSON.parse answer starts from.
 *  No network, no clock, no randomness: every function here is deterministic. */

import { createHash } from 'node:crypto'
import {
  MAX_EVIDENCE_TEXT,
  MAX_TERMS,
  MAX_TERM_LENGTH,
  type EvidenceKind,
  type ResearchEvidence
} from './types'

/** Words that carry no research signal: question plumbing, and the site-generic words
 *  every approved page states (matching on them would make every page match). */
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'for', 'from', 'with', 'without',
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'it', 'its', 'this', 'that', 'these', 'those',
  'to', 'how', 'what', 'when', 'where', 'why', 'which', 'who', 'whom', 'whose',
  'about', 'please', 'tell', 'there', 'here', 'then', 'than', 'also', 'just', 'very',
  'eq', 'eql', 'eqzera', 'everquest', 'legends'
])

/** Control characters, spelled as a unicode property class so no literal control byte
 *  ever lives in a source file (the repo's raw-NUL law). */
const CONTROL_CHARS = /[\p{Cc}]/gu

/** The relevance terms for a run: the entity's words first, then the sanitized query's.
 *  Deduped, stop-worded, bounded. Empty when the plan carries nothing to search with. */
export function queryTerms(plan: { query: string; entity?: string }): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const source of [plan.entity ?? '', plan.query]) {
    for (const word of source.toLowerCase().match(/[a-z0-9']+/g) ?? []) {
      if (word.length < 2 || STOP_WORDS.has(word) || seen.has(word)) continue
      seen.add(word)
      terms.push(word)
      if (terms.length >= MAX_TERMS) return terms
    }
  }
  return terms
}

/** Shape a term for use inside a URL query parameter. The plan is already sanitized by
 *  EQO; this is encoding hygiene, not a filter: only URL-safe characters survive, bounded. */
export function urlTerm(term: string): string {
  return term.replace(/[^A-Za-z0-9'(),. -]/g, '').slice(0, MAX_TERM_LENGTH).trim()
}

/** Stable, kind-unique evidence id: a hash of (kind, url, title). Deterministic across
 *  runs and processes; no clock, no randomness. 20 hex characters of sha256. */
export function buildEvidenceId(kind: EvidenceKind, url: string | null, title: string): string {
  const digest = createHash('sha256').update(`${kind}|${url ?? ''}|${title}`).digest('hex')
  return `research-${kind}-${digest.slice(0, 20)}`
}

/** Collapse a raw extract to one bounded plain-text string: control characters gone,
 *  whitespace collapsed, trimmed. Never returns markup. Source en/em dashes become a
 *  normal hyphen: the repo's copy law (no U+2013/U+2014 in anything a player reads),
 *  applied to extracted text so quoted pages inherit it too. */
export function collapseText(raw: string): string {
  return raw
    .replace(CONTROL_CHARS, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Bound text to at most `max` characters, marking a truncation with plain dots. */
export function boundedText(text: string, max: number = MAX_EVIDENCE_TEXT): string {
  if (text.length <= max) return text
  return `${text.slice(0, max - 3).trimEnd()}...`
}

/** ISO date (yyyy-mm-dd) from an ISO timestamp the source stated, or null when unparseable. */
export function isoDateFromTimestamp(stamp: string | undefined): string | null {
  if (!stamp) return null
  const ms = Date.parse(stamp)
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null
}

/** ISO date from unix seconds (the news index's start_date_epoch), or null. */
export function isoDateFromEpoch(epoch: string | undefined): string | null {
  if (!epoch) return null
  const secs = Number(epoch)
  if (!Number.isFinite(secs) || secs <= 0) return null
  return new Date(secs * 1000).toISOString().slice(0, 10)
}

/** ISO date from the wiki's eqlmetadata `touched` stamp (yyyyMMddHHmmss), or null. */
export function isoDateFromTouched(touched: string | undefined): string | null {
  if (!touched || !/^\d{8}/.test(touched)) return null
  const year = touched.slice(0, 4)
  const month = touched.slice(4, 6)
  const day = touched.slice(6, 8)
  const iso = `${year}-${month}-${day}`
  return Number.isFinite(Date.parse(`${iso}T00:00:00Z`)) ? iso : null
}

/** Whether any relevance term appears in the haystack (case-insensitive containment). */
export function termsHit(haystack: string, terms: readonly string[]): boolean {
  if (terms.length === 0) return false
  const lower = haystack.toLowerCase()
  return terms.some((t) => lower.includes(t))
}

/** Build one evidence record: id from (kind, url, title), text collapsed and bounded. */
export function makeEvidence(input: {
  kind: EvidenceKind
  title: string
  text: string
  attribution: string
  date: string | null
  url: string | null
}): ResearchEvidence {
  const title = collapseText(input.title) || 'Untitled'
  return {
    kind: input.kind,
    title: boundedText(title, 200),
    text: boundedText(collapseText(input.text)),
    attribution: input.attribution,
    date: input.date,
    url: input.url,
    id: buildEvidenceId(input.kind, input.url, title)
  }
}

/** First record wins per id: two sources stating the same page state it once. */
export function dedupeById(records: readonly ResearchEvidence[]): ResearchEvidence[] {
  const seen = new Set<string>()
  const out: ResearchEvidence[] = []
  for (const record of records) {
    if (seen.has(record.id)) continue
    seen.add(record.id)
    out.push(record)
  }
  return out
}

// ---- unknown-to-typed guards: every JSON.parse answer is unknown until narrowed ----

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function asArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null
}

export function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Parse JSON text into unknown. Null on a parse error: a malformed body is a real
 *  negative here, never something to throw at the run. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}