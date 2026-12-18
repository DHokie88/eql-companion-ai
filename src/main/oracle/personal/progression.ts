// ============================================================================
// personal/progression.ts — AA/Leveling progression evidence producer
// ============================================================================
//
// Uses REAL shared types: LevelingSnap, ProgressionSnap

import { computeAAAccounting } from '../../../shared/aa'
import { currentLevelRead } from '../../../shared/currentLevel'
import type {
  CharacterSnap,
  LevelStatement,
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

async function fetchCharacterSnapshot(sources: ProgressionSources): Promise<CharacterSnap | null> {
  const snap = await sources.serveModule('character')
  return (snap?.state as CharacterSnap | undefined) ?? null
}

function buildAARecord(leveling: LevelingSnap | null, capturedAt: string, gaps: string[]): EvidenceRecord | null {
  if (!leveling) return null
  // The shared fold defaults to zero without a gain. An absent balance is not evidence of zero.
  if (!Array.isArray(leveling.aaGains) || !leveling.aaGains.length || !Array.isArray(leveling.aaSpends)
    || !leveling.aaGains.every(gain => Number.isFinite(gain.nowHave))) {
    gaps.push('AA balance unknown: missing balance or spend history')
    return null
  }
  const { unspent, allocated, earned } = computeAAAccounting(leveling.aaGains, leveling.aaSpends)
  return {
    kind: 'character',
    title: 'AA Points',
    text: `${unspent} unspent, ${allocated} allocated, ${earned} earned`,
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

  const limited = levels.slice(maxRecords ? -maxRecords : 0)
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

  return records
}

function levelingStatement(state: LevelingSnap | null): LevelStatement | undefined {
  const ding = state?.levels?.at(-1)
  const rebirth = state?.reincarnations?.filter(event => !event.inferred).at(-1)
  if (rebirth && (!ding || rebirth.ts > ding.ts)) {
    return { level: 1, ts: rebirth.ts, source: 'reincarnation' }
  }
  return ding && { level: ding.level, ts: ding.ts, source: 'ding' }
}

function statedLevelText(statement: LevelStatement): string {
  const source = statement.source === 'who' ? '/who' : statement.source
  return `${source} at ${new Date(statement.ts).toISOString()}`
}

function buildCurrentLevel(
  character: CharacterSnap | null,
  progression: ProgressionSnap | null,
  leveling: LevelingSnap | null
): EvidenceRecord | null {
  // The character fold also sees /who. Dings alone are only a fallback.
  const read = progression && currentLevelRead(character?.level, progression)
  const statement = read ?? character?.level ?? levelingStatement(leveling)
  if (!statement) return null
  const date = new Date(statement.ts).toISOString()
  return {
    kind: 'character',
    title: read?.stale === false ? 'Current Level' : 'Last Stated Level',
    text: `Level ${statement.level} - ${read?.title ?? statedLevelText(statement)}`,
    attribution: levelAttribution(character, read !== null),
    date,
    url: null,
    id: 'progression:levels',
  }
}

function levelAttribution(character: CharacterSnap | null, hasRead: boolean): string {
  if (character?.level) return 'character module'
  return hasRead ? 'progression module' : 'leveling module'
}

function buildAAGainRecords(
  aaGains: LevelingSnap['aaGains'],
  maxRecords: number | undefined
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  if (!aaGains || aaGains.length === 0) return records

  const limited = aaGains.slice(maxRecords ? -maxRecords : 0)
  for (const gain of limited.reverse()) {
    const balance = Number.isFinite(gain.nowHave) ? ` (balance then: ${gain.nowHave})` : ''
    records.push({
      kind: 'history',
      title: 'AA Gain',
      text: `+${gain.amount} AA${balance} at ${new Date(gain.ts).toLocaleString()}`,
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

  const limited = aaSpends.slice(maxRecords ? -maxRecords : 0)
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

function progressionGaps(
  leveling: LevelingSnap | null,
  progression: ProgressionSnap | null,
  character: CharacterSnap | null
): string[] {
  const gaps: string[] = []
  if (!character) gaps.push('Character module snapshot unavailable for level confirmation')
  if (!leveling) gaps.push('Leveling module snapshot unavailable')
  if (!progression) gaps.push('Progression module snapshot unavailable')
  return gaps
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

  const [levelingState, progressionState, characterState] = await Promise.all([
    fetchLevelingSnapshot(sources, signal),
    fetchProgressionSnapshot(sources, signal),
    fetchCharacterSnapshot(sources),
  ])
  checkAbort(signal)
  const capturedAt = new Date().toISOString()
  gaps.push(...progressionGaps(levelingState, progressionState, characterState))
  const aa = buildAARecord(levelingState, capturedAt, gaps)
  if (aa) records.push(aa)
  const currentLevel = buildCurrentLevel(characterState, progressionState, levelingState)
  if (currentLevel) records.push(currentLevel)
  if (levelingState) {
    records.push(...buildLevelUpRecords(levelingState.levels, maxRecords))
    records.push(...buildAAGainRecords(levelingState.aaGains, maxRecords))
    records.push(...buildAASpendRecords(levelingState.aaSpends, maxRecords))
    records.push(...buildAAPotionRecords(levelingState.aaPotions))
    records.push(...buildReincarnationRecords(levelingState.reincarnations))
  }
  if (progressionState) {
    records.push(...buildProgressionRecords(progressionState, capturedAt))
  }

  if (records.length === 0 && levelingState && progressionState) {
    records.push({
      kind: 'character',
      title: 'Progression',
      text: 'No leveling/AA events recorded',
      attribution: 'leveling module',
      date: capturedAt,
      url: null,
      id: 'progression:empty',
    })
  }

  return { records, gaps }
}
