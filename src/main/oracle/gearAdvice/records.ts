// ============================================================================
// gearAdvice records — the plain record shape, deterministic content-keyed
// IDs, and REAL bounding (slices that happen, caps that are enforced).
//
// ID LAW: an ID is a content hash of kind + title + text. No global counter
// (no races), no Date.now, no Math.random: the same evidence always carries
// the same ID, different content always differs, and the kind is inside the
// hash so IDs are unique by kind. Two records with identical content dedupe.
//
// COPY LAW: no em or en dashes anywhere in a record (owner rule JOS-106) and
// never the raw question. Bounding slices with a literal '...' marker; it is
// a real slice, not a truthy expression that always wins.
// ============================================================================

import { createHash } from 'node:crypto'
import type { EvidenceKind } from './types'

export const MAX_RECORDS = 26
export const MAX_TEXT = 1400
const MAX_TITLE = 160
const MAX_ATTRIBUTION = 240
const TRUNCATION = '...'

export interface GearEvidenceRecord {
  kind: EvidenceKind
  title: string
  text: string
  attribution: string
  /** ISO date when a source states one, else null. Never fabricated. */
  date: string | null
  url: string | null
  id: string
}

export interface RecordSeed {
  kind: EvidenceKind
  title: string
  text: string
  attribution: string
  date?: string | null
  url?: string | null
}

/** Deterministic, concurrency-safe, unique by kind: a hash of the content. */
export function evidenceId(kind: EvidenceKind, title: string, text: string): string {
  const digest = createHash('sha256')
    .update(`${kind}\u0000${title}\u0000${text}`)
    .digest('hex')
    .slice(0, 16)
  return `ge-${kind}-${digest}`
}

/** A real slice: identity under the cap, truncated with a marker over it. */
export function boundedText(text: string, max: number = MAX_TEXT): string {
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - TRUNCATION.length))}${TRUNCATION}`
}

/** ISO date when the string starts with one, null otherwise. */
export function isoOrNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value : null
}

export function makeRecord(seed: RecordSeed): GearEvidenceRecord {
  const title = boundedText(seed.title, MAX_TITLE)
  const text = boundedText(seed.text)
  return {
    kind: seed.kind,
    title,
    text,
    attribution: boundedText(seed.attribution, MAX_ATTRIBUTION),
    date: isoOrNull(seed.date ?? null),
    url: seed.url ?? null,
    id: evidenceId(seed.kind, title, text)
  }
}

/** First-seen wins: identical content (same ID) is stated once. */
export function dedupeById(records: readonly GearEvidenceRecord[]): GearEvidenceRecord[] {
  const seen = new Set<string>()
  const out: GearEvidenceRecord[] = []
  for (const record of records) {
    if (seen.has(record.id)) continue
    seen.add(record.id)
    out.push(record)
  }
  return out
}

export function limitRecords(records: readonly GearEvidenceRecord[], max: number = MAX_RECORDS): GearEvidenceRecord[] {
  return records.slice(0, max)
}

/** Join bounded lines, saying how many were held back rather than hiding it. */
export function joinCapped(lines: readonly string[], cap: number): string {
  if (lines.length <= cap) return lines.join('\n')
  const shown = lines.slice(0, cap)
  return `${shown.join('\n')}\n...and ${String(lines.length - cap)} more`
}

/** Milliseconds as hours with one decimal; the copy never says 'ms'. */
export function formatHours(ms: number): string {
  return `${(ms / 3_600_000).toFixed(1)}h`
}

export function formatEta(ms: number | null): string {
  return ms === null ? 'no pace stated' : `about ${formatHours(ms)}`
}