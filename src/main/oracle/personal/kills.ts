// ============================================================================
// personal/kills.ts — Kill counts evidence producer
// ============================================================================
//
// Uses REAL shared types: KillsSnap with v and mobs: KillMap, KillInfo with tiers

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  KillsSnap,
  CharacterRef,
} from './types'
import { killTotals, tierRuns, TIER_OPEN_WORLD, TIER_UNKNOWN } from '../../../shared/kills'

export interface KillsSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: KillsSources): CharacterRef | null {
  return sources.getActiveCharacter()
}

function validateCharacterRef(
  character: CharacterRef | null,
  gaps: string[]
): character is CharacterRef {
  if (!character) {
    gaps.push('No active character')
    return false
  }
  if (!character.name?.trim() || !character.server?.trim()) {
    gaps.push('Active character missing name or server')
    return false
  }
  return true
}

async function fetchKillsSnapshot(
  sources: KillsSources,
  signal: AbortSignal | undefined
): Promise<KillsSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('kills')
  checkAbort(signal)
  return (snap?.state as KillsSnap) ?? null
}

function formatTier(tier: number): string {
  if (tier === TIER_OPEN_WORLD) return 'open'
  if (tier === TIER_UNKNOWN) return 'unknown'
  return `d${tier}`
}

function buildKillsRecords(
  killsSnap: KillsSnap,
  maxRecords: number | undefined,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const killMap = killsSnap.mobs

  if (Object.keys(killMap).length === 0) {
    records.push({
      kind: 'history',
      title: 'Kill Counts',
      text: 'No kills recorded this session',
      attribution: 'kills module',
      date: capturedAt,
      url: null,
      id: 'kills:empty',
    })
    return records
  }

  // Total across all mobs
  let totalKills = 0
  let totalCredited = 0
  for (const info of Object.values(killMap)) {
    const totals = killTotals(info.tiers)
    totalKills += totals.count
    totalCredited += totals.credited
  }

  records.push({
    kind: 'history',
    title: 'Total Kills',
    text: `${totalKills} kills across ${Object.keys(killMap).length} mob types (${totalCredited} credited to you)`,
    attribution: 'kills module',
    date: capturedAt,
    url: null,
    id: 'kills:summary',
  })

  // Sort mobs by total kills descending
  const sorted = Object.entries(killMap)
    .map(([mobKey, info]) => {
      const totals = killTotals(info.tiers)
      return { mobKey, info, totals }
    })
    .sort((a, b) => b.totals.count - a.totals.count)

  const limited = maxRecords ? sorted.slice(0, maxRecords - 1) : sorted

  for (const { mobKey, info, totals } of limited) {
    const runs = tierRuns(info.tiers)
    const tierStr = runs.map((r) => `${formatTier(r.tier)}:${r.count}`).join(', ')
    const creditedStr = totals.credited > 0 ? ` (${totals.credited} credited)` : ''
    const bestTier = totals.bestTier === TIER_OPEN_WORLD ? 'open' : totals.bestTier === TIER_UNKNOWN ? 'unknown' : `d${totals.bestTier}`
    
    records.push({
      kind: 'history',
      title: info.display,
      text: `${totals.count} kill${totals.count !== 1 ? 's' : ''}${creditedStr} - tiers: ${tierStr} - best: ${bestTier}`,
      attribution: 'kills module',
      date: capturedAt,
      url: null,
      id: `kills:${mobKey.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    })
  }

  return records
}

export async function produceKillsEvidence(
  sources: KillsSources,
  options: EvidenceOptions = {}
): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  const records: EvidenceRecord[] = []
  const gaps: string[] = []

  checkAbort(signal)

  const character = getCharacterRef(sources)
  if (!validateCharacterRef(character, gaps)) {
    return { records, gaps }
  }

  const killsSnap = await fetchKillsSnapshot(sources, signal)
  if (!killsSnap || typeof killsSnap !== 'object') {
    gaps.push('Kills module snapshot unavailable')
    return { records, gaps }
  }

  const capturedAt = new Date().toISOString()
  records.push(...buildKillsRecords(killsSnap, maxRecords, capturedAt))

  return { records, gaps }
}