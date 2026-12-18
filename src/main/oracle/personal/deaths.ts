// ============================================================================
// personal/deaths.ts — Death recap evidence producer
// ============================================================================
//
// Uses REAL shared types: DeathSnap with recaps: DeathRecap[]

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  DeathSnap,
  DeathRecap,
  CharacterRef,
} from './types'

export interface DeathsSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
}

export async function produceDeathsEvidence(
  sources: DeathsSources,
  options: EvidenceOptions = {}
): Promise<EvidenceBatch> {
  const { signal, maxRecords } = options
  const records: EvidenceRecord[] = []
  const gaps: string[] = []

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

  const character = validateCharacterForDeaths(sources, signal)
  if (!character) {
    gaps.push('No active character')
    return { records, gaps }
  }

  const recaps = await fetchDeathRecaps(sources, signal)
  if (!recaps) {
    gaps.push('Deaths module snapshot unavailable')
    records.push(buildNoRecapsRecord())
    return { records, gaps }
  }

  if (recaps.length === 0) {
    records.push(buildNoDeathsRecord())
    return { records, gaps }
  }

  // Sort by timestamp descending
  const sorted = [...recaps].sort((a, b) => b.ts - a.ts)
  const limited = maxRecords ? sorted.slice(0, maxRecords) : sorted

  for (let i = 0; i < limited.length; i++) {
    records.push(buildDeathRecord(limited[i], i))
    records.push(...buildLastHitRecords(limited[i], i))
  }

  return { records, gaps }
}

function validateCharacterForDeaths(
  sources: DeathsSources,
  signal: AbortSignal | undefined
): CharacterRef | null {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const character = sources.getActiveCharacter()
  if (!character) return null
  if (!character.name?.trim() || !character.server?.trim()) return null
  return character
}

async function fetchDeathRecaps(
  sources: DeathsSources,
  signal: AbortSignal | undefined
): Promise<DeathRecap[] | null> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const snap = await sources.serveModule('deaths')
  return (snap?.state as DeathSnap)?.recaps ?? null
}

function buildNoRecapsRecord(): EvidenceRecord {
  return {
    kind: 'history',
    title: 'Recent Deaths',
    text: 'No death recaps available this session',
    attribution: 'deaths module',
    date: new Date().toISOString(),
    url: null,
    id: 'deaths:empty',
  }
}

function buildNoDeathsRecord(): EvidenceRecord {
  return {
    kind: 'history',
    title: 'Recent Deaths',
    text: 'No deaths this session',
    attribution: 'deaths module',
    date: new Date().toISOString(),
    url: null,
    id: 'deaths:none',
  }
}

function buildDeathRecord(
  recap: DeathRecap,
  index: number
): EvidenceRecord {
  const timeStr = new Date(recap.ts).toLocaleString()
  const zone = recap.zone ? ` in ${recap.zone}` : ''

  // Use byAttacker for top sources
  const topSources = recap.byAttacker
    .slice(0, 3)
    .map((s) => `${s.name} (${s.amount} dmg)`)
    .join(', ')

  return {
    kind: 'history',
    title: `Death ${index + 1}`,
    text: `${timeStr}${zone} - ${topSources || 'no damage recorded'}`,
    attribution: 'deaths module',
    date: new Date(recap.ts).toISOString(),
    url: null,
    id: `deaths:${recap.ts}-${index}`,
  }
}

function buildLastHitRecords(
  recap: DeathRecap,
  index: number
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  if (!recap.hits || recap.hits.length === 0) return records

  const hits = recap.hits.slice(-5).reverse() // Last 5 hits, most recent first
  for (let j = 0; j < hits.length; j++) {
    const hit = hits[j]
    const spell = hit.dtype ? ` [${hit.dtype}]` : ''
    records.push({
      kind: 'history',
      title: `  Last hit ${j + 1}`,
      text: `${hit.attacker} ${hit.skill} for ${hit.amount}${hit.crit ? ' (crit)' : ''}${spell} at ${new Date(hit.ts).toLocaleTimeString()}`,
      attribution: 'deaths module',
      date: new Date(hit.ts).toISOString(),
      url: null,
      id: `deaths:${recap.ts}-${index}-hit-${j}`,
    })
  }
  return records
}