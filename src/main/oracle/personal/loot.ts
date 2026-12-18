// ============================================================================
// personal/loot.ts — Loot history evidence producer
// ============================================================================
//
// Uses REAL shared types: LootEvent[]

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  LootEvent,
  CharacterRef,
} from './types'

export interface LootSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: LootSources): CharacterRef | null {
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

async function fetchLootSnapshot(
  sources: LootSources,
  signal: AbortSignal | undefined
): Promise<LootEvent[] | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('loot')
  checkAbort(signal)
  return (snap?.state as LootEvent[]) ?? null
}

function buildLootRecords(
  lootEvents: LootEvent[],
  maxRecords: number | undefined,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []

  if (lootEvents.length === 0) {
    records.push({
      kind: 'history',
      title: 'Loot History',
      text: 'No loot events recorded this session',
      attribution: 'loot module',
      date: capturedAt,
      url: null,
      id: 'loot:empty',
    })
    return records
  }

  const sorted = [...lootEvents].sort((a, b) => b.ts - a.ts)
  const limited = maxRecords ? sorted.slice(0, maxRecords) : sorted

  for (let i = 0; i < limited.length; i++) {
    const event = limited[i]
    const date = new Date(event.ts).toISOString()
    const source = event.source ? ` from ${event.source}` : ''
    const zone = event.zone ? ` in ${event.zone}` : ''
    const disp = event.disposition ? ` [${event.disposition}]` : ''
    const count = event.count && event.count > 1 ? ` x${event.count}` : ''
    const created = event.created ? ` → ${event.created}` : ''

    records.push({
      kind: 'history',
      title: `Loot ${i + 1}`,
      text: `${event.item}${count}${source}${zone}${disp}${created}`,
      attribution: 'loot module',
      date,
      url: null,
      id: `loot:${event.ts}-${i}`,
    })
  }

  return records
}

export async function produceLootEvidence(
  sources: LootSources,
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

  const lootEvents = await fetchLootSnapshot(sources, signal)
  if (!lootEvents || !Array.isArray(lootEvents)) {
    gaps.push('Loot module snapshot unavailable')
    return { records, gaps }
  }

  const capturedAt = new Date().toISOString()
  records.push(...buildLootRecords(lootEvents, maxRecords, capturedAt))

  return { records, gaps }
}