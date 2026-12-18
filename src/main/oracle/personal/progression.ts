// ============================================================================
// personal/progression.ts — AA/Leveling progression evidence producer
// ============================================================================
//
// Uses REAL shared types: LevelingSnap, ProgressionSnap

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  LevelingSnap,
  ProgressionSnap,
  CharacterRef,
} from './types'

export interface ProgressionSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: ProgressionSources): CharacterRef | null {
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

async function fetchLevelingSnapshot(
  sources: ProgressionSources,
  signal: AbortSignal | undefined
): Promise<LevelingSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('leveling')
  checkAbort(signal)
  return (snap?.state as LevelingSnap) ?? null
}

async function fetchProgressionSnapshot(
  sources: ProgressionSources,
  signal: AbortSignal | undefined
): Promise<ProgressionSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('progression')
  checkAbort(signal)
  return (snap?.state as ProgressionSnap) ?? null
}

function buildAARecord(
  levelingState: LevelingSnap,
  progressionState: ProgressionSnap | null,
  capturedAt: string
): EvidenceRecord {
  // Unspent AA from LevelingSnap (net allocation + unspent)
  // Or from ProgressionSnap's AA ledger
  let currentAA = 0
  if (levelingState.aaGains && levelingState.aaGains.length > 0) {
    currentAA = levelingState.aaGains[levelingState.aaGains.length - 1].nowHave
  }
  return {
    kind: 'character',
    title: 'AA Points',
    text: `${currentAA} unspent (this session)`,
    attribution: 'leveling module',
    date: capturedAt,
    url: null,
    id: 'progression:aa',
  }
}

function buildLevelUpRecords(
  levels: LevelingSnap['levels'],
  maxRecords: number | undefined
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  if (!levels || levels.length === 0) return records

  const limited = maxRecords ? levels.slice(-maxRecords) : levels
  for (const lvl of limited.reverse()) {
    records.push({
      kind: 'character',
      title: 'Level Up',
      text: `Reached level ${lvl.level} at ${new Date(lvl.ts).toLocaleString()}`,
      attribution: 'leveling module',
      date: new Date(lvl.ts).toISOString(),
      url: null,
      id: `progression:level-${lvl.level}`,
    })
  }

  // Also add a summary record for the most recent level
  const latest = levels[levels.length - 1]
  records.push({
    kind: 'character',
    title: 'Current Level',
    text: `Level ${latest.level} (reached ${new Date(latest.ts).toLocaleString()})`,
    attribution: 'leveling module',
    date: new Date(latest.ts).toISOString(),
    url: null,
    id: 'progression:levels',
  })

  return records
}

function buildAAGainRecords(
  aaGains: LevelingSnap['aaGains'],
  maxRecords: number | undefined
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  if (!aaGains || aaGains.length === 0) return records

  const limited = maxRecords ? aaGains.slice(-maxRecords) : aaGains
  for (const gain of limited.reverse()) {
    records.push({
      kind: 'history',
      title: 'AA Gain',
      text: `+${gain.amount} AA (now ${gain.nowHave}) at ${new Date(gain.ts).toLocaleString()}`,
      attribution: 'leveling module',
      date: new Date(gain.ts).toISOString(),
      url: null,
      id: `progression:aa-gain-${gain.ts}`,
    })
  }
  return records
}

function buildAASpendRecords(
  aaSpends: LevelingSnap['aaSpends'],
  maxRecords: number | undefined
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  if (!aaSpends || aaSpends.length === 0) return records

  const limited = maxRecords ? aaSpends.slice(-maxRecords) : aaSpends
  for (const spend of limited.reverse()) {
    records.push({
      kind: 'history',
      title: 'AA Spend',
      text: `Spent ${spend.cost} on ${spend.ability}${spend.rank ? ` R${spend.rank}` : ''} at ${new Date(spend.ts).toLocaleString()}`,
      attribution: 'leveling module',
      date: new Date(spend.ts).toISOString(),
      url: null,
      id: `progression:aa-spend-${spend.ts}`,
    })
  }
  return records
}

function buildAAPotionRecords(aaPotions: LevelingSnap['aaPotions']): EvidenceRecord[] {
  if (!aaPotions || aaPotions.length === 0) return []
  return [{
    kind: 'history',
    title: 'AA Potions',
    text: `${aaPotions.length} potion${aaPotions.length !== 1 ? 's' : ''} used this session`,
    attribution: 'leveling module',
    date: new Date().toISOString(),
    url: null,
    id: 'progression:aa-potions',
  }]
}

function buildReincarnationRecords(reincarnations: LevelingSnap['reincarnations']): EvidenceRecord[] {
  if (!reincarnations || reincarnations.length === 0) return []
  return reincarnations.map((rein: import('../../../shared/reincarnation').ReincarnationEvent) => ({
    kind: 'character' as const,
    title: 'Reincarnation',
    text: rein.inferred ? 'Possible' : 'Confirmed',
    attribution: 'leveling module (reincarnation)',
    date: new Date().toISOString(),
    url: null,
    id: 'progression:reincarnation',
  }))
}

function buildProgressionRecords(
  progState: ProgressionSnap,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  
  // Experience summary
  if (progState.expTs.length > 0) {
    const expCount = progState.expTs.length
    const partyExp = progState.expFlag.filter((f) => f & 2).length
    records.push({
      kind: 'history',
      title: 'Experience Events',
      text: `${expCount} exp events (${partyExp} party)`,
      attribution: 'progression module',
      date: capturedAt,
      url: null,
      id: 'progression:exp-summary',
    })
  }
  
  // Credited kills
  if (progState.killTs.length > 0) {
    records.push({
      kind: 'history',
      title: 'Credited Kills',
      text: `${progState.killTs.length} kills credited to you`,
      attribution: 'progression module',
      date: capturedAt,
      url: null,
      id: 'progression:kills-summary',
    })
  }
  
  // Zone intervals
  if (progState.zoneStart.length > 0) {
    const zones = progState.zoneName.filter((z, i) => progState.zoneStart[i] !== undefined)
    records.push({
      kind: 'history',
      title: 'Zone Timeline',
      text: `${zones.length} zones visited: ${zones.slice(0, 5).join(', ')}${zones.length > 5 ? '...' : ''}`,
      attribution: 'progression module',
      date: capturedAt,
      url: null,
      id: 'progression:zones',
    })
  }
  
  return records
}

export async function produceProgressionEvidence(
  sources: ProgressionSources,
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

  const [levelingState, progressionState] = await Promise.all([
    fetchLevelingSnapshot(sources, signal),
    fetchProgressionSnapshot(sources, signal),
  ])

  if (!levelingState) {
    gaps.push('Leveling module snapshot unavailable')
    return { records, gaps }
  }

  const capturedAt = new Date().toISOString()
  records.push(buildAARecord(levelingState, progressionState, capturedAt))
  records.push(...buildLevelUpRecords(levelingState.levels, maxRecords))
  records.push(...buildAAGainRecords(levelingState.aaGains, maxRecords))
  records.push(...buildAASpendRecords(levelingState.aaSpends, maxRecords))
  records.push(...buildAAPotionRecords(levelingState.aaPotions))
  records.push(...buildReincarnationRecords(levelingState.reincarnations))
  
  if (progressionState) {
    records.push(...buildProgressionRecords(progressionState, capturedAt))
  }

  if (records.length === 0) {
    records.push({
      kind: 'character',
      title: 'Progression',
      text: 'No leveling/AA events this session',
      attribution: 'leveling module',
      date: capturedAt,
      url: null,
      id: 'progression:empty',
    })
  }

  return { records, gaps }
}