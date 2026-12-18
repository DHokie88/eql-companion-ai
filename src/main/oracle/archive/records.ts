// records.ts — the pure shaping half: answers + coverage in, shared plain evidence records
// out. Mirrors the sibling lane's record law (title <= 120, text <= 1200, stable ids so a
// re-ask REPLACES rather than accumulates).
//
// SAFE FIELDS ONLY in text: counts, typed game names (mob/item/zone — public game knowledge
// the repo's own catalogs carry), local timestamps and stated limits. Never a file path,
// never an install root, never a raw log line, never chat. The character's own name appears
// in NO record: the index is per-character by construction and the record says "this
// character" instead.
//
// NO EM DASHES in any user-facing string (repo copy law) — every dash here is ' - '.

import type { ParsedQuestion, TopicAnswer } from './query'
import type { ArchiveCoverageInfo, ArchiveEvidenceRecord } from './types'

const ATTRIBUTION = 'EQ Oracle - local log archive history'
const TITLE_CAP = 120
const TEXT_CAP = 1200
const TOP_ZONE_CAP = 5
const TOP_ITEM_CAP = 5

const TOPIC_LABELS: Record<TopicAnswer['topic'], string> = {
  loot: 'loot',
  kills: 'kills',
  zones: 'zones',
  all: 'activity'
}

function isoOf(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString()
}

function clampText(text: string): string {
  return text.length <= TEXT_CAP ? text : `${text.slice(0, TEXT_CAP - 1)}…`
}

function record(input: {
  kind: ArchiveEvidenceRecord['kind']
  id: string
  title: string
  text: string
  date: string | null
}): ArchiveEvidenceRecord {
  return {
    kind: input.kind,
    title: input.title.slice(0, TITLE_CAP),
    text: clampText(input.text),
    attribution: ATTRIBUTION,
    date: input.date,
    url: null,
    id: `oracle-archive:${input.id}`
  }
}

/** Local wall-clock rendering of an instant — the log's own frame, never UTC-shifted. */
function localStamp(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => (n < 10 ? `0${n}` : String(n))
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function scopeLabel(parsed: ParsedQuestion): string {
  return parsed.window === null ? 'all indexed time' : parsed.window.label
}

function countLines(answer: TopicAnswer): string[] {
  const lines: string[] = []
  const scope = answer.window === null ? 'all indexed time' : `the window ${answer.window.label}`
  lines.push(`Indexed local log history for this character, ${scope}:`)
  if (answer.topic === 'all' || answer.topic === 'kills') {
    lines.push(`Kills: ${answer.counts.kill}.`)
  }
  if (answer.topic === 'all' || answer.topic === 'loot') {
    const stacks = answer.counts.loot === 0 ? '' : ` (${answer.lootStacks} items stacked)`
    lines.push(`Loot lines: ${answer.counts.loot}${stacks}.`)
  }
  if (answer.topic === 'all' || answer.topic === 'zones') {
    lines.push(`Zone entries: ${answer.counts.zone}.`)
  }
  return lines
}

function topLines(answer: TopicAnswer): string[] {
  const lines: string[] = []
  if (answer.topZones.length > 0) {
    const zones = answer.topZones.slice(0, TOP_ZONE_CAP).map((z) => `${z.name} (${z.count})`).join(', ')
    lines.push(`Most active zones: ${zones}.`)
  }
  if (answer.topItems.length > 0) {
    const items = answer.topItems.slice(0, TOP_ITEM_CAP)
      .map((item) => `${item.name} x${item.count}${item.amount > item.count ? ` (${item.amount})` : ''}`)
      .join(', ')
    lines.push(`Top loot sources: ${items}.`)
  }
  return lines
}

function limitLines(answer: TopicAnswer, coverage: ArchiveCoverageInfo): string[] {
  const lines: string[] = []
  if (answer.truncated) {
    const scope = answer.window === null ? 'all indexed time' : answer.window.label
    lines.push(`LIMIT: more than the row cap matched; counts above are a floor for ${scope}.`)
  }
  if (coverage.aborted) {
    lines.push('LIMIT: indexing was cancelled mid-pass; the index may not hold the newest lines.')
  }
  return lines
}

function answerText(answer: TopicAnswer, coverage: ArchiveCoverageInfo): string {
  const lines = countLines(answer)
  lines.push(...topLines(answer))
  if (answer.firstTs !== null && answer.lastTs !== null) {
    lines.push(`Range in index: ${localStamp(answer.firstTs)} to ${localStamp(answer.lastTs)} (local).`)
  }
  lines.push(coverageText(coverage))
  lines.push(...limitLines(answer, coverage))
  return lines.join('\n')
}

function coverageText(coverage: ArchiveCoverageInfo): string {
  const parts = [`Coverage: ${coverage.sourceCount} source file(s) read-only`]
  if (coverage.firstTs !== null) parts.push(`indexed ${localStamp(coverage.firstTs)} to ${localStamp(coverage.lastTs ?? coverage.firstTs)} (local)`)
  else parts.push('no facts indexed yet')
  if (coverage.missingSources > 0) parts.push(`${coverage.missingSources} source(s) unreadable`)
  if (coverage.skipped > 0) parts.push(`${coverage.skipped} entr(ies) skipped as unsafe or symlinks`)
  return parts.join('; ') + '.'
}

const LIMITS_TEXT = [
  'Limits of this lane:',
  '- Only three whitelisted fact kinds are indexed: kills, loot lines and zone entries. Raw lines and chat are never stored.',
  '- Overlapping sources (a sealed copy of a range the live log still holds) are merged by fact identity; a same-second duplicate across sources collapses to one.',
  '- Only exact character and server logs and copies dated _YYYY-MM or _YYYY-MM-DD are included.',
  '- A file that does not end in a newline leaves its last line unindexed until it grows.',
  '- Indexing is incremental and cancellable; a cancelled pass resumes from its last line boundary.'
].join('\n')

/**
 * The records for one answered question: one 'history' record per topic answer plus one
 * 'notes' record carrying the standing limits. Ids are stable per (topic, window) so a
 * re-ask of the same question replaces the same records.
 */
export function archiveEvidenceRecords(input: {
  parsed: ParsedQuestion
  answers: TopicAnswer[]
  coverage: ArchiveCoverageInfo
  nowIso: string
}): ArchiveEvidenceRecord[] {
  const records = input.answers.map((answer) => {
    const topicKey = answer.topic
    const windowKey = answer.window?.key ?? 'all'
    return record({
      kind: 'history',
      id: `history:${topicKey}:${windowKey}`,
      title: `Historical ${TOPIC_LABELS[topicKey]} - ${scopeLabel(input.parsed)}`,
      text: answerText(answer, input.coverage),
      date: isoOf(answer.lastTs)
    })
  })
  records.push(record({
    kind: 'notes',
    id: 'notes:limits',
    title: `Archive history limits - ${scopeLabel(input.parsed)}`,
    text: LIMITS_TEXT,
    date: input.nowIso
  }))
  return records
}

/** The quiet empty state: no active character means no index, and the record says exactly that. */
export function noCharacterRecord(nowIso: string): ArchiveEvidenceRecord {
  return record({
    kind: 'notes',
    id: 'notes:no-character',
    title: 'Archive history - no character log',
    text: [
      'No active character log is visible on this machine, so no history could be indexed.',
      'The game writing a log (or the Settings gear pointing at the right install) is what this lane needs.'
    ].join('\n'),
    date: nowIso
  })
}
