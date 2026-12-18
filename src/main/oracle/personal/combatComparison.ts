import type { EvidenceRecord, EvidenceOptions, EvidenceBatch, CombatSnapshot, CharacterRef } from './types'
import type { SegmentSummary, FightSearchResult } from '../../../shared/combat'
import { hasCharacter, unavailable, number, identity, record } from './combatEvidence'
import { detectFightTarget } from './router'

export interface CombatComparisonSources {
  serveCombat: (opts?: { maxSegments?: number }) => Promise<CombatSnapshot>
  serveSearchFights: (query: string, limit: number | undefined) => Promise<FightSearchResult>
  getActiveCharacter: () => CharacterRef | null
}

export async function produceCombatComparisonEvidence(sources: CombatComparisonSources, options: EvidenceOptions = {}, question = ''): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (!hasCharacter(sources, signal)) return { records: [], gaps: ['No active character'] }
  const target = detectFightTarget(question)
  if (target) return searchEvidence(sources, signal, target, maxRecords)
  const snap = await sources.serveCombat({ maxSegments: maxRecords ?? 10 })
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const reason = unavailable(snap)
  if (reason) return { records: [], gaps: [reason] }
  return browseEvidence(snap, maxRecords)
}

async function searchEvidence(sources: CombatComparisonSources, signal: AbortSignal | undefined, target: string, max?: number) {
  let result: FightSearchResult
  try {
    result = await sources.serveSearchFights(target, max ?? 10)
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new DOMException('Aborted', 'AbortError')
    }
    return { records: [], gaps: ['Fight search is unavailable from the engine.'] }
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const records = [record('Fight Search', `${target}: ${result.corpus} fights searched, ${result.hits.length} returned; relevance ranked by the engine.`, 'combat:fight-search')]
  records.push(...result.hits.slice(0, max).map(h => summaryRecord(h.summary, 'search')))
  return { records, gaps: ['Fight search summaries do not establish a shared roster or per-source damage scope.'] }
}

function browseEvidence(snap: CombatSnapshot, max?: number) {
  const summaries = snap.segments.filter(s => s.kind === 'fight' || s.kind === 'current').slice(0, max)
  const records = summaries.map(s => summaryRecord(s))
  if (!records.length) records.push(record('Fight Comparison', 'No fight history available', 'combat:fight-comparison-empty'))
  return { records, gaps: ['Browsing serialized fight summaries cannot reconstruct source ownership outside each summary.'] }
}

// Segment totals cover every attacker in the encounter; only a named-target
// search may label the rate, and it must never be claimed as personal DPS.
function summaryRecord(fight: SegmentSummary, scope: 'segment' | 'search' = 'segment'): EvidenceRecord {
  const rate = scope === 'search' ? 'encounter DPS (not personal DPS)' : 'DPS'
  return record(fight.name, `${fight.name}: ${number(fight.total)} total; ${number(Math.round(fight.dps))} ${rate} over ${number(fight.durationSec)}s (${number(fight.activeSec)}s active); ${fight.active ? 'LIVE' : 'ENDED'}${fight.zone ? `; zone ${fight.zone}` : ''}.`,
    `combat:fight:${identity(fight.id)}`, fight.startTs)
}
