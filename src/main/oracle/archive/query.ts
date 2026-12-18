// query.ts — PURE question parsing + aggregation. No fs, no store construction; the store
// arrives as an argument so every rule here is testable against a temp index.
//
// THE OVERLAP LAW: a sealed archive copy and the live log can hold the same range, so the
// same event can arrive from two sources. Dedupe happens HERE, at aggregation, by fact
// identity (ts, kind, name, zone, amount): per fact key, the source holding the MOST rows
// for that key owns it (a same-second repeat inside ONE source is two rows = two events),
// ties go to the first source in row order; every other source's copy of the key is
// overlap and drops. The consequence is stated in the records: a count is exact for the
// indexed range, and a pathological cross-source same-second duplicate collapses to one —
// a floor, never an invented number.
//
// Time bounds are LOCAL wall-clock (the log's own frame): month names, YYYY-MM, explicit
// days, "last N days/weeks/months", "this month", "last month", "last week/month". A
// window the parser cannot read is no window — the answer covers all indexed time and
// says so.

import { terms } from '../search'
import type { ArchiveScope, ArchiveStore, FactRow } from './store'
import type { ArchiveFact, ArchiveCoverageInfo } from './types'

/** Rows fetched per aggregation before the answer says 'truncated' instead of lying. */
export const ANSWER_ROW_CAP = 20_000

export type TopicKey = 'loot' | 'kills' | 'zones'

export interface ArchiveWindow {
  /** Inclusive local epoch ms. */
  from: number
  /** Inclusive local epoch ms. */
  to: number
  /** Human label for the record title. */
  label: string
  /** Stable id fragment: '2026-09', '2026-09-10', 'last-7-days', 'this-month', ... */
  key: string
}

export interface ParsedQuestion {
  relevant: boolean
  /** Empty = every indexed kind answers the question. */
  topics: TopicKey[]
  window: ArchiveWindow | null
}

export interface TopicAnswer {
  topic: TopicKey | 'all'
  kinds: readonly ArchiveFact['kind'][] | undefined
  counts: Record<ArchiveFact['kind'], number>
  total: number
  /** Loot only: the sum of stacked amounts. */
  lootStacks: number
  topZones: { name: string; count: number }[]
  topItems: { name: string; count: number; amount: number }[]
  firstTs: number | null
  lastTs: number | null
  /** True when the row cap bit — the counts are then a floor and the record says so. */
  truncated: boolean
  window: ArchiveWindow | null
}

const MONTH_NAMES: Record<string, number> = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3,
  may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7,
  september: 8, sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10,
  december: 11, dec: 11
}

const TOPIC_TERMS: Record<TopicKey, string[]> = {
  loot: ['loot', 'loots', 'looted'],
  kills: ['kill', 'kills', 'killed', 'slain', 'slays'],
  zones: ['zone', 'zones', 'entered', 'enter', 'zoned']
}

const HISTORICAL_TERMS = new Set([
  'history', 'historical', 'archive', 'archives', 'past', 'previous', 'previously',
  'before', 'since', 'month', 'months', 'year', 'years', 'week', 'weeks', 'day',
  'days', 'logged', 'recorded', 'indexed', 'earlier', 'beforehand'
])

const KINDS_BY_TOPIC: Record<TopicKey, ArchiveFact['kind'][]> = {
  loot: ['loot'],
  kills: ['kill'],
  zones: ['zone']
}

const MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 0)
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function monthWindow(year: number, monthIndex: number): ArchiveWindow {
  return {
    from: new Date(year, monthIndex, 1).getTime(),
    to: new Date(year, monthIndex + 1, 1).getTime() - 1,
    label: `${MONTH_LABELS[monthIndex]} ${year}`,
    key: `${year}-${pad2(monthIndex + 1)}`
  }
}

function dayWindow(year: number, monthIndex: number, day: number): ArchiveWindow {
  return {
    from: new Date(year, monthIndex, day).getTime(),
    to: new Date(year, monthIndex, day + 1).getTime() - 1,
    label: `${MONTH_LABELS[monthIndex]} ${day}, ${year}`,
    key: `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`
  }
}

const isYearToken = (token: string | undefined): boolean =>
  token !== undefined && /^20\d{2}$/.test(token)

/** "2026-09" written straight into the question. */
function parseIsoMonth(raw: string): ArchiveWindow | null {
  const iso = /(^|\D)(20\d{2})-(0[1-9]|1[0-2])($|\D)/.exec(raw)
  if (iso === null) return null
  return monthWindow(Number(iso[2]), Number(iso[3]) - 1)
}

/**
 * A month NAME token, with its optional trailing year and day: "august", "august 2026",
 * "august 10", "august 10 2026". Returns the window and how many tokens it consumed.
 */
function parseMonthToken(
  tokens: string[], i: number, nowYear: number
): { window: ArchiveWindow; consumed: number } | null {
  const monthIndex = MONTH_NAMES[tokens[i]]
  if (monthIndex === undefined) return null
  let year = nowYear
  let day: number | null = null
  let j = i + 1
  if (isYearToken(tokens[j])) {
    year = Number(tokens[j])
    j += 1
  }
  if (tokens[j] !== undefined && /^\d{1,2}$/.test(tokens[j])) {
    day = Number(tokens[j])
    j += 1
  }
  if (isYearToken(tokens[j])) {
    // "august 10 2026" — a year may follow the day; "august 2026" was caught above.
    year = Number(tokens[j])
  }
  if (day !== null && day >= 1 && day <= 31) {
    return { window: dayWindow(year, monthIndex, day), consumed: j - i }
  }
  return { window: monthWindow(year, monthIndex), consumed: j - i }
}

const DAY_MS = 86_400_000

/** Counted forms: "last N days|weeks|months". Null when the unit is none of those. */
function countedWindow(
  count: number, unit: string, now: number, nowDate: Date
): ArchiveWindow | null {
  if (unit.startsWith('day')) {
    return {
      from: new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - (count - 1)).getTime(),
      to: new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1).getTime() - 1,
      label: `last ${count} ${count === 1 ? 'day' : 'days'}`,
      key: `last-${count}-days`
    }
  }
  if (unit.startsWith('week')) {
    return {
      from: now - count * 7 * DAY_MS,
      to: now,
      label: `last ${count} ${count === 1 ? 'week' : 'weeks'}`,
      key: `last-${count}-weeks`
    }
  }
  if (unit.startsWith('month')) {
    return {
      from: new Date(nowDate.getFullYear(), nowDate.getMonth() - count + 1, 1).getTime(),
      to: new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 1).getTime() - 1,
      label: `last ${count} ${count === 1 ? 'month' : 'months'}`,
      key: `last-${count}-months`
    }
  }
  return null
}

/** The bare forms: "last week" / "last month" are one unit, no number printed. */
function bareRelativeWindow(
  n: string | undefined, now: number, nowDate: Date
): ArchiveWindow | null {
  if (n === 'week') return { from: now - 7 * DAY_MS, to: now, label: 'last week', key: 'last-1-week' }
  if (n === 'month') {
    return {
      from: new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1).getTime(),
      to: new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime() - 1,
      label: 'last month',
      key: 'last-month'
    }
  }
  return null
}

/** "last 7 days", "last week", "last month", "this month" — relative to an injected now. */
function parseRelativeWindow(
  tokens: string[], i: number, now: number, nowDate: Date
): ArchiveWindow | null {
  const token = tokens[i]
  if (token === 'this' && tokens[i + 1] === 'month') {
    return {
      from: new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime(),
      to: new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 1).getTime() - 1,
      label: 'this month',
      key: 'this-month'
    }
  }
  if (token !== 'last' && token !== 'past') return null
  const n = tokens[i + 1]
  const unit = tokens[i + 2]
  if (n !== undefined && /^\d{1,3}$/.test(n) && unit !== undefined) {
    const count = Number(n)
    if (count >= 1 && count <= 3650) {
      const counted = countedWindow(count, unit, now, nowDate)
      if (counted !== null) return counted
    }
  }
  return bareRelativeWindow(n, now, nowDate)
}

/**
 * Parse the time bound out of the token stream. Deterministic and single-pass: the first
 * readable bound wins, and an unreadable question gets NO window (full indexed coverage)
 * rather than a guessed one.
 */
function parseWindow(tokens: string[], raw: string, now: number): ArchiveWindow | null {
  const iso = parseIsoMonth(raw)
  if (iso !== null) return iso
  const nowDate = new Date(now)
  for (let i = 0; i < tokens.length; i += 1) {
    const month = parseMonthToken(tokens, i, nowDate.getFullYear())
    if (month !== null) return month.window
    const relative = parseRelativeWindow(tokens, i, now, nowDate)
    if (relative !== null) return relative
  }
  return null
}

/** The relevance gate: a historical/topic/month term, or nothing happens at all. */
export function parseArchiveQuestion(question: string, now: number): ParsedQuestion {
  const raw = question.toLowerCase()
  const tokens = tokenize(question)
  const wordSet = new Set(terms(question))
  const topics: TopicKey[] = []
  for (const topic of Object.keys(TOPIC_TERMS) as TopicKey[]) {
    if (TOPIC_TERMS[topic].some((term) => wordSet.has(term))) topics.push(topic)
  }
  const window = parseWindow(tokens, raw, now)
  const historical = [...wordSet].some((term) => HISTORICAL_TERMS.has(term))
    || tokens.some((token) => MONTH_NAMES[token] !== undefined)
  return { relevant: topics.length > 0 || window !== null || historical, topics, window }
}

/** Fact identity for cross-source overlap collapse — the typed fields only, never a line. */
function dedupeKey(row: FactRow): string {
  return `${row.ts}|${row.kind}|${row.name}|${row.zone ?? ''}|${row.amount ?? ''}`
}

/**
 * The overlap law as code: group the rows by fact key, pick the OWNING source per key
 * (most rows for that key; ties go to the first source in row order), keep only that
 * source's rows. Everything else was an overlapping copy of an event already counted.
 */
function collapseOverlaps(rows: readonly FactRow[]): FactRow[] {
  const perSource = new Map<string, Map<string, number>>()
  for (const row of rows) {
    const key = dedupeKey(row)
    let bySource = perSource.get(key)
    if (bySource === undefined) {
      bySource = new Map()
      perSource.set(key, bySource)
    }
    bySource.set(row.sourceKey, (bySource.get(row.sourceKey) ?? 0) + 1)
  }
  const owner = new Map<string, string>()
  const bestCount = new Map<string, number>()
  for (const row of rows) {
    const key = dedupeKey(row)
    const count = perSource.get(key)?.get(row.sourceKey) ?? 0
    const current = owner.get(key)
    const best = bestCount.get(key) ?? 0
    if (current === undefined || count > best) {
      owner.set(key, row.sourceKey)
      bestCount.set(key, count)
    }
  }
  return rows.filter((row) => owner.get(dedupeKey(row)) === row.sourceKey)
}

function zoneOf(row: FactRow): string | undefined {
  return row.zone ?? (row.kind === 'zone' ? row.name : undefined)
}

function topBy(rows: readonly FactRow[], keyOf: (row: FactRow) => string | undefined, cap: number) {
  const counts = new Map<string, { name: string; count: number; amount: number }>()
  for (const row of rows) {
    const key = keyOf(row)
    if (key === undefined) continue
    const entry = counts.get(key) ?? { name: key, count: 0, amount: 0 }
    entry.count += 1
    entry.amount += row.amount ?? 0
    counts.set(key, entry)
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, cap)
}

function emptyCounts(): Record<ArchiveFact['kind'], number> {
  return { kill: 0, loot: 0, zone: 0 }
}

interface Tally {
  counts: Record<ArchiveFact['kind'], number>
  lootStacks: number
  firstTs: number | null
  lastTs: number | null
}

function tally(rows: readonly FactRow[]): Tally {
  const counts = emptyCounts()
  let lootStacks = 0
  let firstTs: number | null = null
  let lastTs: number | null = null
  for (const row of rows) {
    counts[row.kind] += 1
    if (row.kind === 'loot') lootStacks += row.amount ?? 0
    if (firstTs === null || row.ts < firstTs) firstTs = row.ts
    if (lastTs === null || row.ts > lastTs) lastTs = row.ts
  }
  return { counts, lootStacks, firstTs, lastTs }
}

/** Aggregate one topic's answer out of the index, overlaps collapsed, cap stated. */
export function answerTopic(
  store: ArchiveStore,
  scope: ArchiveScope,
  topic: TopicKey | 'all',
  window: ArchiveWindow | null
): TopicAnswer {
  const kinds = topic === 'all' ? undefined : KINDS_BY_TOPIC[topic]
  const rows = store.queryFacts({
    ...scope,
    fromTs: window?.from,
    toTs: window?.to,
    kinds,
    limit: ANSWER_ROW_CAP + 1
  })
  const truncated = rows.length > ANSWER_ROW_CAP
  const kept = collapseOverlaps(truncated ? rows.slice(0, ANSWER_ROW_CAP) : rows)
  const { counts, lootStacks, firstTs, lastTs } = tally(kept)
  const zoneTopic = topic === 'zones'
  const topZones = topBy(zoneTopic ? kept : kept.filter((row) => row.kind !== 'zone'), zoneOf, 5)
    .map(({ name, count }) => ({ name, count }))
  const topItems = topic === 'loot' || topic === 'all'
    ? topBy(kept.filter((row) => row.kind === 'loot'), (row) => row.name, 5)
    : []
  return {
    topic,
    kinds,
    counts,
    total: kept.length,
    lootStacks,
    topZones,
    topItems,
    firstTs,
    lastTs,
    truncated,
    window
  }
}

/** One answer per requested topic, or a single 'all' answer when the question named none. */
export function answerQuestion(
  store: ArchiveStore,
  parsed: ParsedQuestion,
  scope: ArchiveScope
): TopicAnswer[] {
  if (parsed.topics.length === 0) return [answerTopic(store, scope, 'all', parsed.window)]
  return parsed.topics.map((topic) => answerTopic(store, scope, topic, parsed.window))
}

/** Coverage facts for the records: exact source count, exact indexed range, exact gaps. */
export function coverageOf(
  run: { outcomes: { missing?: boolean; scannedBytes: number }[]; aborted: boolean; skipped: number },
  store: ArchiveStore,
  scope: ArchiveScope
): ArchiveCoverageInfo {
  const bounds = store.coverage(scope)
  let scannedBytes = 0
  let missingSources = 0
  for (const outcome of run.outcomes) {
    scannedBytes += outcome.scannedBytes
    if (outcome.missing === true) missingSources += 1
  }
  return {
    sourceCount: run.outcomes.length,
    missingSources,
    skipped: run.skipped,
    firstTs: bounds.firstTs,
    lastTs: bounds.lastTs,
    scannedBytes,
    aborted: run.aborted
  }
}
