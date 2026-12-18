// ============================================================================
// personal/character.ts — Character summary evidence producer
// ============================================================================
//
// Uses REAL shared types: CharacterSnap (level?: LevelStatement), ComboSnap, currentLevelRead

import type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  CharacterSnap,
  ComboSnap,
  ComboCorrection,
  ClassAbbr,
  CharacterLoadout,
  LoadoutBook,
  CharacterRef,
} from './types'
import { currentLevelRead, dingStatement } from '../../../shared/currentLevel'
import { resolvedClasses, intervalConfidence } from '../../../shared/classCombo'

export interface CharacterSources {
  serveModule: (moduleId: string) => Promise<{ seq: number; state: unknown } | null>
  serveModuleOnly: (moduleId: string, only: readonly string[]) => Promise<{ seq: number; state: unknown } | null>
  getActiveCharacter: () => CharacterRef | null
  getComboCorrections: (charId: string) => ComboCorrection[]
  getLoadoutBook: (charId: string) => LoadoutBook
  matchingLoadout: (book: LoadoutBook, classes: readonly ClassAbbr[]) => CharacterLoadout | null
}

function checkAbort(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function getCharacterRef(sources: CharacterSources): CharacterRef | null {
  return sources.getActiveCharacter()
}

function validateCharacterRef(
  character: CharacterRef | null,
  gaps: string[]
): character is CharacterRef {
  if (!character) {
    gaps.push('No active character - cannot produce character evidence')
    return false
  }
  if (!character.name?.trim() || !character.server?.trim()) {
    gaps.push('Active character missing name or server')
    return false
  }
  return true
}

async function fetchCharacterSnapshot(
  sources: CharacterSources,
  signal: AbortSignal | undefined
): Promise<CharacterSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('character')
  checkAbort(signal)
  return (snap?.state as CharacterSnap) ?? null
}

async function fetchComboSnapshot(
  sources: CharacterSources,
  signal: AbortSignal | undefined
): Promise<ComboSnap | null> {
  checkAbort(signal)
  const snap = await sources.serveModule('combo')
  checkAbort(signal)
  return (snap?.state as ComboSnap) ?? null
}

function buildLevelRecord(levelRead: import('../../../shared/currentLevel').CurrentLevelRead, capturedAt: string): EvidenceRecord {
  const staleCue = levelRead.stale ? ` (${levelRead.cue})` : levelRead.cue ? ` (${levelRead.cue})` : ''
  return {
    kind: 'character',
    title: 'Level',
    text: `Level ${levelRead.level}${staleCue} - ${levelRead.title}`,
    attribution: 'character module + leveling module',
    date: capturedAt,
    url: null,
    id: 'character:level',
  }
}

function buildComboRecords(
  interval: import('../../../shared/classCombo').ComboInterval,
  capturedAt: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const resolved = resolvedClasses(interval)
  const conf = Math.round(intervalConfidence(interval) * 100)
  const provenance = interval.slots[0]?.provenance ?? 'inferred'
  const provLabel = provenance === 'who' ? ' (/who)' : provenance === 'user' ? ' (user)' : ''
  if (resolved.length > 0) {
    records.push({
      kind: 'character',
      title: 'Class Combo',
      text: `${resolved.join(' / ')}${provLabel} - ${conf}% confidence`,
      attribution: 'combo module',
      date: capturedAt,
      url: null,
      id: 'character:combo',
    })
  }
  for (let i = 0; i < interval.slots.length; i++) {
    const slot = interval.slots[i]
    if (slot.candidates.length > 1 && slot.candidates.length < 16) {
      records.push({
        kind: 'character',
        title: `Combo Slot ${i + 1}`,
        text: `Ambiguous: ${slot.candidates.join(', ')} (${Math.round(slot.confidence * 100)}%)`,
        attribution: 'combo module',
        date: capturedAt,
        url: null,
        id: `character:combo-slot-${i}`,
      })
    }
  }
  return records
}

function buildLoadoutComboRecords(loadout: CharacterLoadout, capturedAt: string): EvidenceRecord {
  return {
    kind: 'character',
    title: 'Class Combo (loadout)',
    text: loadout.classes.join(' / '),
    attribution: 'loadout book',
    date: capturedAt,
    url: null,
    id: 'character:combo-loadout',
  }
}

function buildZoneRecord(state: CharacterSnap, capturedAt: string): EvidenceRecord | null {
  if (!state.zone) return null
  return {
    kind: 'character',
    title: 'Current Zone',
    text: state.zone,
    attribution: 'character module',
    date: capturedAt,
    url: null,
    id: 'character:zone',
  }
}

function buildServerRecord(character: CharacterRef, capturedAt: string): EvidenceRecord {
  return {
    kind: 'character',
    title: 'Server',
    text: character.server,
    attribution: 'active character ref',
    date: capturedAt,
    url: null,
    id: 'character:server',
  }
}

function buildNameRecord(character: CharacterRef, capturedAt: string): EvidenceRecord {
  return {
    kind: 'character',
    title: 'Character Name',
    text: character.name,
    attribution: 'active character ref',
    date: capturedAt,
    url: null,
    id: 'character:name',
  }
}

function buildLastWhoRecord(state: CharacterSnap, levelStatement: import('../../../shared/currentLevel').LevelStatement | null | undefined, capturedAt: string): EvidenceRecord | null {
  if (!state.lastWho || !levelStatement || state.lastWho.ts === levelStatement.ts) return null
  return {
    kind: 'character',
    title: 'Last /who Row',
    text: `Level ${state.lastWho.level} at ${new Date(state.lastWho.ts).toLocaleString()} (source: /who)`,
    attribution: 'character module',
    date: capturedAt,
    url: null,
    id: 'character:last-who',
  }
}

function buildLocRecord(state: CharacterSnap, capturedAt: string): EvidenceRecord | null {
  if (!state.loc) return null
  return {
    kind: 'character',
    title: 'Last /loc',
    text: `NS ${state.loc.ns}, EW ${state.loc.ew}, Z ${state.loc.z} at ${new Date(state.loc.ts).toLocaleTimeString()} in ${state.loc.zone}`,
    attribution: 'character module',
    date: capturedAt,
    url: null,
    id: 'character:loc',
  }
}

function buildCharacterRecords(
  character: CharacterRef,
  state: CharacterSnap,
  context: {
    comboSnap: ComboSnap | null
    progressionSnap: import('../../../shared/progressionTypes').ProgressionSnap | null
    loadout: CharacterLoadout | null
    capturedAt: string
    comboCorrections: import('../../../shared/classCombo').ComboCorrection[]
  }
): EvidenceRecord[] {
  const records: EvidenceRecord[] = []
  const { comboSnap, progressionSnap, loadout, capturedAt, comboCorrections } = context

  // Level - use currentLevelRead for honest provenance
  const levelRead = buildLevelRead(state, progressionSnap)
  if (levelRead) {
    records.push(buildLevelRecord(levelRead, capturedAt))
  }

  // Class combo from ComboSnap or loadout
  records.push(...buildClassComboRecords(comboSnap, loadout, capturedAt))

  // User combo corrections (if any)
  const correctionRecords = buildComboCorrectionRecords(comboCorrections, capturedAt)
  records.push(...correctionRecords)

  // Zone
  const zoneRecord = buildZoneRecord(state, capturedAt)
  if (zoneRecord) records.push(zoneRecord)

  // Server & Character Name
  records.push(buildServerRecord(character, capturedAt))
  records.push(buildNameRecord(character, capturedAt))

  // Last /who row if different from current level
  const levelStatement = state.level ?? (progressionSnap ? dingStatement(progressionSnap) : null)
  const lastWhoRecord = buildLastWhoRecord(state, levelStatement, capturedAt)
  if (lastWhoRecord) records.push(lastWhoRecord)

  // /loc if available
  const locRecord = buildLocRecord(state, capturedAt)
  if (locRecord) records.push(locRecord)

  return records
}

function buildLevelRead(
  state: CharacterSnap,
  progressionSnap: import('../../../shared/progressionTypes').ProgressionSnap | null
): import('../../../shared/currentLevel').CurrentLevelRead | null {
  if (progressionSnap) {
    const levelStatement = state.level ?? dingStatement(progressionSnap)
    return currentLevelRead(levelStatement, progressionSnap)
  }
  if (state.level) {
    const levelStatement = state.level
    const emptyProgression = {
      expTs: [], expPct: [], expFlag: [], killTs: [], killZone: [], killCredit: [],
      witnessTs: [], recentKills: [], lootTs: [], doorTs: [], zoneStart: [], zoneEnd: [],
      zoneName: [], offlineStart: [], offlineEnd: [], offlineCamped: [], levelTs: [],
      levelValue: [], aaGainTs: [], aaGainAmount: [], lastTs: 0, windowStart: 0, dropped: 0,
    } as import('../../../shared/progressionTypes').ProgressionSnap
    const levelRead = currentLevelRead(levelStatement, emptyProgression)
    if (levelRead) {
      return { ...levelRead, cue: (levelRead.cue ? levelRead.cue + '; ' : '') + 'progression snapshot unavailable for staleness check', stale: true }
    }
  }
  return null
}

function buildClassComboRecords(
  comboSnap: ComboSnap | null,
  loadout: CharacterLoadout | null,
  capturedAt: string
): EvidenceRecord[] {
  if (comboSnap?.current) {
    return buildComboRecords(comboSnap.current, capturedAt)
  }
  if (loadout?.classes.length) {
    return [buildLoadoutComboRecords(loadout, capturedAt)]
  }
  return []
}

function buildComboCorrectionRecords(
  comboCorrections: import('../../../shared/classCombo').ComboCorrection[],
  capturedAt: string
): EvidenceRecord[] {
  if (!comboCorrections || comboCorrections.length === 0) return []
  return [{
    kind: 'character',
    title: 'User Combo Corrections',
    text: comboCorrections.map((c) => `${c.classes.join(' / ')} (${new Date(c.setAt).toLocaleTimeString()})`).join('; '),
    attribution: 'combo module (user corrections)',
    date: capturedAt,
    url: null,
    id: 'character:combo-corrections',
  }]
}

export async function produceCharacterEvidence(
  sources: CharacterSources,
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

  const charId = `${character.name.trim().toLowerCase()}_${character.server.trim().toLowerCase()}`

  // Fetch all needed snapshots in parallel
  const [charState, comboSnap] = await Promise.all([
    fetchCharacterSnapshot(sources, signal),
    fetchComboSnapshot(sources, signal),
  ])

  // Loadout info
  const loadoutBook = sources.getLoadoutBook(charId)
  const currentClasses = comboSnap?.current
    ? resolvedClasses(comboSnap.current)
    : loadoutBook.loadouts.find((l) => l.classes.length > 0)?.classes ?? []
  const loadout = sources.matchingLoadout(loadoutBook, currentClasses)

  checkAbort(signal)

  // Also need progression snap for level history - fetch full ProgressionSnap from progression module
  const progressionSnap = await sources.serveModule('progression').then((s) => s?.state as import('../../../shared/progressionTypes').ProgressionSnap | null)
  checkAbort(signal)

  // Get combo corrections
  const comboCorrections = sources.getComboCorrections(charId)
  checkAbort(signal)

  const capturedAt = new Date().toISOString()
  if (charState) {
    records.push(...buildCharacterRecords(character, charState, { comboSnap, progressionSnap, loadout, capturedAt, comboCorrections }))
  } else {
    gaps.push('Character module snapshot unavailable or stale')
  }

  if (maxRecords && records.length > maxRecords) {
    return { records: records.slice(0, maxRecords), gaps }
  }

  return { records, gaps }
}