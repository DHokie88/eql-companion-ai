import type { SpellByLevelResult, SpellRankingsResult, SpellRankingRow } from '../../../shared/spellAnalysis'
import type { SpellComparisonResult, SpellDetailResult, SpellSearchResult, SpellSummary } from '../../../shared/spellLibrary'
import { throwIfAborted } from './abort'
import { collectPaged } from './collect'
import { rankEquals, stripRank } from './question'
import { byLevelQuery, compareQuery, detailQuery, evaluationLevel, rankingsQuery, searchQuery } from './queries'
import { byLevelRecord, compareRecord, datasetDate, detailRecord, noteRecord, rankingRecord, searchRecord } from './records'
import { DETAIL_CANDIDATE_CAP, PAGE_SIZE, SEARCH_CAP, type ClientEvidenceIntent, type ClientEvidenceQuery, type ClientEvidenceRecord, type SpellNameQuery } from './types'

interface Resolution {
  matches: SpellSummary[]
  nameFound: boolean
  date: string | null
  snapshotId?: string
}

/** Name resolution: one text search, then exact name and rank matching against the returned rows. */
async function resolveName(query: ClientEvidenceQuery, target: SpellNameQuery, signal: AbortSignal, seedSnapshotId?: string): Promise<Resolution> {
  const collected = await collectPaged<SpellSummary, SpellSearchResult>(signal, query, 'search', {
    build: (page, snapshotId) => ({ text: target.name, page, pageSize: PAGE_SIZE, ...(snapshotId ? { snapshotId } : {}) }),
    seedSnapshotId
  })
  const wanted = target.name.toLowerCase()
  const named = collected.rows.filter(row => stripRank(row.name).toLowerCase() === wanted)
  const matches = named.filter(row => rankEquals(row.rank, target.rank))
    .sort((a, b) => a.id - b.id)
  return { matches, nameFound: named.length > 0, date: datasetDate(collected.dataset), snapshotId: collected.dataset?.snapshotId }
}

function nameNotes(target: SpellNameQuery, resolution: Resolution, usage: 'each' | 'first' = 'each'): ClientEvidenceRecord[] {
  const key = target.name.toLowerCase()
  if (!resolution.matches.length && resolution.nameFound && target.rank) {
    return [noteRecord(`missing:${key}:${target.rank}`, 'Spell rank not in catalog',
      `The catalog includes ${target.name}, but not rank ${target.rank}.`, resolution.date)]
  }
  if (resolution.matches.length === 0) {
    return [noteRecord(`missing:${key}`, 'Spell not in catalog',
      `The current spell catalog has no spell named "${target.name}".`, resolution.date)]
  }
  if (resolution.matches.length === 1) return []
  const tail = usage === 'each'
    ? 'each is listed separately below.'
    : 'the first (lowest-numbered) row is used for the comparison.'
  return [noteRecord(`ambiguous:${key}`, 'Multiple catalog rows share this name',
    `${resolution.matches.length} catalog rows match "${target.name}"; ${tail}`, resolution.date)]
}

async function detailRoute(query: ClientEvidenceQuery, intent: ClientEvidenceIntent, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  const records: ClientEvidenceRecord[] = []
  for (const target of intent.names) {
    throwIfAborted(signal)
    const resolution = await resolveName(query, target, signal)
    records.push(...nameNotes(target, resolution))
    const shown = resolution.matches.slice(0, DETAIL_CANDIDATE_CAP)
    if (resolution.matches.length > shown.length) {
      records.push(noteRecord(`capped:${target.name.toLowerCase()}`, 'More matches than shown',
        `Only the first ${shown.length} of ${resolution.matches.length} rows named "${target.name}" are shown.`, resolution.date))
    }
    for (const row of shown) {
      throwIfAborted(signal)
      const detail = await query<SpellDetailResult>('detail', detailQuery(row.id, intent, resolution.snapshotId))
      throwIfAborted(signal)
      const record = detailRecord(detail)
      if (record) records.push(record)
    }
  }
  return records
}

async function compareRoute(query: ClientEvidenceQuery, intent: ClientEvidenceIntent, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  const records: ClientEvidenceRecord[] = []
  const ids: number[] = []
  let snapshotId: string | undefined
  for (const target of intent.names) {
    throwIfAborted(signal)
    const resolution = await resolveName(query, target, signal, snapshotId)
    records.push(...nameNotes(target, resolution, 'first'))
    snapshotId ??= resolution.snapshotId
    if (resolution.matches.length > 0) ids.push(resolution.matches[0].id)
  }
  if (ids.length === 0) return records
  throwIfAborted(signal)
  const comparison = await query<SpellComparisonResult>('compare', compareQuery(ids.slice(0, 4), intent, snapshotId))
  throwIfAborted(signal)
  records.push(compareRecord(comparison))
  return records
}

async function rankingsRoute(query: ClientEvidenceQuery, intent: ClientEvidenceIntent, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  const level = evaluationLevel(intent)
  const categoryTab = intent.category ?? 'dd'
  const ranked = await collectPaged<SpellRankingRow, SpellRankingsResult>(signal, query, 'rankings',
    { build: (page, snapshotId) => rankingsQuery(intent, { page, snapshotId, group: 'ranked' }) })
  const records: ClientEvidenceRecord[] = ranked.rows.map((row) =>
    rankingRecord(row, intent, { zeroMana: false, categoryTab, sortBy: intent.sortBy, level, dataset: ranked.dataset }))
  if (ranked.truncated) records.push(noteRecord('rankings-truncated', 'Ranking incomplete',
    `The service reported ${ranked.total} eligible rows; ${ranked.rows.length} were collected within the page guard.`,
    datasetDate(ranked.dataset)))
  if ((ranked.first.groupCounts?.zeroMana ?? 0) > 0) {
    const free = await collectPaged<SpellRankingRow, SpellRankingsResult>(signal, query, 'rankings',
      { build: (page, snapshotId) => rankingsQuery(intent, { page, snapshotId, group: 'zero-mana', sortBy: 'amount' }),
        seedSnapshotId: ranked.dataset?.snapshotId })
    for (const row of free.rows) {
      records.push(rankingRecord(row, intent,
        { zeroMana: true, categoryTab, sortBy: 'amount', level, dataset: free.dataset ?? ranked.dataset }))
    }
    if (free.truncated) records.push(noteRecord('zero-mana-truncated', 'Free-spell list incomplete',
      `The service reported ${free.total} free spells; ${free.rows.length} were collected within the page guard.`,
      datasetDate(free.dataset)))
  } else if (ranked.total === 0) {
    records.push(noteRecord('rankings-empty', 'No eligible spells',
      'The current catalog has no spells matching this ranking question\'s filters.', datasetDate(ranked.dataset)))
  }
  return dedupeById(records)
}

async function byLevelRoute(query: ClientEvidenceQuery, intent: ClientEvidenceIntent, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  const collected = await collectPaged<SpellSummary, SpellByLevelResult>(signal, query, 'byLevel',
    { build: (page, snapshotId) => byLevelQuery(intent, { page, snapshotId }) })
  const records = collected.rows.map((row) => byLevelRecord(row, collected.dataset))
  if (collected.truncated) records.push(noteRecord('by-level-truncated', 'List incomplete',
    `The service reported ${collected.total} spells; ${collected.rows.length} were collected within the page guard.`,
    datasetDate(collected.dataset)))
  return records
}

async function searchRoute(query: ClientEvidenceQuery, intent: ClientEvidenceIntent, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  const collected = await collectPaged<SpellSummary, SpellSearchResult>(signal, query, 'search',
    { build: (page, snapshotId) => searchQuery(intent, { page, snapshotId, type: intent.category }), cap: SEARCH_CAP })
  const records = collected.rows.map((row) => searchRecord(row, collected.dataset))
  if (collected.rows.length === 0) {
    records.push(noteRecord('search-empty', 'No matching spells',
      'The current catalog has no spells matching this question\'s filters.', datasetDate(collected.dataset)))
  } else if (collected.truncated) {
    records.push(noteRecord('search-truncated', 'Listing truncated',
      `Showing the first ${collected.rows.length} of ${collected.total} matching spells.`, datasetDate(collected.dataset)))
  }
  return records
}

function dedupeById(records: ClientEvidenceRecord[]): ClientEvidenceRecord[] {
  const seen = new Set<string>()
  const unique: ClientEvidenceRecord[] = []
  for (const record of records) {
    if (!seen.has(record.id)) { seen.add(record.id); unique.push(record) }
  }
  return unique
}

export async function runRoute(query: ClientEvidenceQuery, intent: ClientEvidenceIntent, signal: AbortSignal): Promise<ClientEvidenceRecord[]> {
  switch (intent.route) {
    case 'rankings': return rankingsRoute(query, intent, signal)
    case 'byLevel': return byLevelRoute(query, intent, signal)
    case 'detail': return detailRoute(query, intent, signal)
    case 'compare': return compareRoute(query, intent, signal)
    default: return searchRoute(query, intent, signal)
  }
}