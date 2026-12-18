// ============================================================================
// personal/index.ts — Main entry point for personal evidence oracle
// ============================================================================
//
// Exports async personalEvidence(question: string, signal: AbortSignal) that routes
// the question to the appropriate evidence producers and aggregates results.
// Real app sources are loaded lazily via dynamic imports so node:test works
// without Electron. Synthetic tests can still inject their own sources.

import { classifyQuestion } from './router'
import type {
  EvidenceRecord,
  EvidenceBatch,
  PersonalEvidenceSources,
  PersonalEvidenceOptions,
  QuestionIntent,
  CharacterRef,
} from './types'
import type { SnapshotOpts } from '../../../shared/combat'
import { produceCharacterEvidence } from './character'
import { produceGearEvidence } from './gear'
import { produceLootEvidence } from './loot'
import { produceKillsEvidence } from './kills'
import { produceBuffsEvidence } from './buffs'
import { produceTimersEvidence } from './timers'
import { produceProgressionEvidence } from './progression'
import { produceDeathsEvidence } from './deaths'
import { produceResistProcsEvidence } from './resistProcs'
import { producePetEvidence } from './pet'
import { produceCombatLastFightEvidence } from './combatLastFight'
import { produceCombatComparisonEvidence } from './combatComparison'
import { produceCombatBestEvidence } from './combatBest'

/**
 * The exact gap text published when no character is selected. Exported so the
 * evidence broker can recognise the unbound state and refuse to spend
 * character-lane citations on sources that could belong to any character.
 */
export const NO_ACTIVE_CHARACTER_GAP = 'No active character - cannot produce personal evidence'

let cachedSources: PersonalEvidenceSources | null = null

async function getRealSources(): Promise<PersonalEvidenceSources> {
  if (cachedSources) return cachedSources

  const [
    { getActiveCharacter },
    { serveModuleSnapshot, serveModuleSnapshotOnly, serveCombatSnapshot, serveSearchFights },
    { buildCharacterSheet },
    { loadInventoryDump },
    { getLoadoutBook },
    { getComboCorrections },
    { matchingLoadout },
  ] = await Promise.all([
    import('../../session'),
    import('../../dataServer/serveShim'),
    import('../../ipc/characterSheet'),
    import('../../outputs'),
    import('../../storeLoadouts'),
    import('../../store'),
    import('../../../shared/loadouts'),
  ])

  cachedSources = {
    serveModule: serveModuleSnapshot,
    serveModuleOnly: serveModuleSnapshotOnly,
    serveCombat: (opts?: SnapshotOpts) => serveCombatSnapshot(opts ?? {}, () => ({
      selectedId: '',
      selected: null,
      segments: [],
      inCombat: false,
      zone: '',
      recent: [],
      stance: {},
      poison: { coat: { utility: undefined, combat: [] }, slow: { pulls: 0, landed: 0, noLand: 0, window: 0 } },
      zoneSessions: [],
      hydrating: true,
      roster: { seen: false, members: [], lastSignalTs: 0 },
    })),
    serveSearchFights: (query: string, limit: number | undefined) =>
      serveSearchFights(query, limit, () => { throw new Error('Fight search unavailable') }),
    getActiveCharacter,
    buildCharacterSheet: () => Promise.resolve(buildCharacterSheet()),
    loadInventoryDump: (characterName?: string, server?: string) => {
      const loaded = loadInventoryDump(characterName, server)
      if (!loaded) return Promise.resolve(null)
      return Promise.resolve({ path: loaded.path, loadedAt: loaded.loadedAt, dump: loaded.dump })
    },
    getLoadoutBook,
    getComboCorrections,
    matchingLoadout,
  }

  return cachedSources
}

function validateCharacterRef(
  character: CharacterRef | null,
  gaps: string[]
): character is CharacterRef {
  if (!character) {
    gaps.push(NO_ACTIVE_CHARACTER_GAP)
    return false
  }
  if (!character.name?.trim() || !character.server?.trim()) {
    gaps.push('Active character missing name or server')
    return false
  }
  return true
}

function addGapRecords(records: EvidenceRecord[], gaps: string[]): void {
  for (const gap of gaps) {
    records.push({
      kind: 'notes',
      title: 'Data Gap',
      text: gap,
      attribution: 'personal oracle',
      date: new Date().toISOString(),
      url: null,
      id: `notes:gap-${gap.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`,
    })
  }
}

function applyMaxTotalRecords(records: EvidenceRecord[], maxTotalRecords: number | undefined): void {
  if (maxTotalRecords && records.length > maxTotalRecords) {
    records.splice(maxTotalRecords)
  }
}

async function executeProducer(
  intent: QuestionIntent,
  sources: PersonalEvidenceSources,
  options: { signal?: AbortSignal; maxRecords?: number },
  question: string
): Promise<EvidenceBatch> {
  try {
    return await routeToProducer(intent, sources, options, question)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw e
    }
    return { records: [], gaps: ['Personal observation unavailable.'] }
  }
}

/**
 * Produce personal evidence for a natural-language question.
 *
 * @param question - The user's question in plain English
 * @param signal - Abort signal for cancellation
 * @param sources - Optional dependency-injected source adapters (for testing)
 * @param options - Optional options including record limits
 * @returns Array of evidence records with kind, title, text, attribution, date, url, id
 */
export async function personalEvidence(
  question: string,
  signal: AbortSignal,
  sources?: PersonalEvidenceSources,
  options?: Omit<PersonalEvidenceOptions, 'signal'>
): Promise<EvidenceRecord[]> {
  const allRecords: EvidenceRecord[] = []
  const allGaps: string[] = []

  // Check abort signal early
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  // Classify the question FIRST - irrelevant questions return [] cheaply without calling sources
  const intent = classifyQuestion(question).intent

  // For unrecognized/general intent, return empty array cheaply (no source calls)
  if (intent === 'general') {
    return []
  }

  if (intent === 'clarification' || intent === 'personal-unknown') {
    const batch = await PRODUCERS[intent]({} as PersonalEvidenceSources, {}, question)
    addGapRecords(allRecords, batch.gaps)
    return allRecords
  }

  // Resolve sources: use injected ones or load real app sources
  const resolvedSources = sources ?? await getRealSources()

  // Validate character reference before querying sources
  const character = resolvedSources.getActiveCharacter()
  if (!validateCharacterRef(character, allGaps)) {
    addGapRecords(allRecords, allGaps)
    return allRecords
  }

  // Execute the appropriate producer
  const batch = await executeProducer(
    intent,
    resolvedSources,
    { signal, maxRecords: options?.maxRecords },
    question
  )

  allRecords.push(...batch.records)
  allGaps.push(...batch.gaps)

  // Apply global maxTotalRecords limit
  applyMaxTotalRecords(allRecords, options?.maxTotalRecords)

  // Add gap records if any
  addGapRecords(allRecords, allGaps)

  return allRecords
}

async function routeToProducer(
  intent: QuestionIntent,
  sources: PersonalEvidenceSources,
  options: { signal?: AbortSignal; maxRecords?: number },
  question: string
): Promise<EvidenceBatch> {
  const producer = PRODUCERS[intent]
  if (producer) {
    return producer(sources, options, question)
  }

  // Should not reach here since 'general' is handled above
  return { records: [], gaps: ['Question intent not classified'] }
}

const PRODUCERS: Record<
  QuestionIntent,
  (
    sources: PersonalEvidenceSources,
    options: { signal?: AbortSignal; maxRecords?: number },
    question: string
  ) => Promise<EvidenceBatch>
> = {
  clarification: () => Promise.resolve({ records: [], gaps: ['Which next step do you mean: gear, quests, leveling, AAs, or something else?'] }),
  'personal-unknown': () => Promise.resolve({ records: [], gaps: ['No matching personal data reader was found for this question. Please specify the character data or tab you mean.'] }),
  'character-summary': (_sources, _options, _question) =>
    produceCharacterEvidence(
      {
        serveModule: _sources.serveModule,
        serveModuleOnly: _sources.serveModuleOnly,
        getActiveCharacter: _sources.getActiveCharacter,
        getComboCorrections: _sources.getComboCorrections,
        getLoadoutBook: _sources.getLoadoutBook,
        matchingLoadout: _sources.matchingLoadout,
      },
      _options
    ),
  gear: (_sources, _options, _question) =>
    produceGearEvidence(
      {
        buildCharacterSheet: _sources.buildCharacterSheet,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options, _question
    ),
  loot: (_sources, _options, _question) =>
    produceLootEvidence(
      {
        serveModule: _sources.serveModule,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  kills: (_sources, _options, _question) =>
    produceKillsEvidence(
      {
        serveModule: _sources.serveModule,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  buffs: (_sources, _options, _question) =>
    produceBuffsEvidence(
      {
        serveModule: _sources.serveModule,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  timers: (_sources, _options, _question) =>
    produceTimersEvidence(
      {
        serveModule: _sources.serveModule,
        serveModuleOnly: _sources.serveModuleOnly,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  progression: (_sources, _options, _question) =>
    produceProgressionEvidence(
      {
        serveModule: _sources.serveModule,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  deaths: (_sources, _options, _question) =>
    produceDeathsEvidence(
      {
        serveModule: _sources.serveModule,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  'resist-procs': (_sources, _options, _question) =>
    produceResistProcsEvidence(
      {
        serveCombat: _sources.serveCombat,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  pet: (_sources, _options, _question) =>
    producePetEvidence(
      {
        serveCombat: _sources.serveCombat,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  'combat-best-dps': (_sources, _options) => produceCombatBestEvidence(_sources, _options),
  'combat-last-fight': (_sources, _options, _question) =>
    produceCombatLastFightEvidence(
      {
        serveCombat: _sources.serveCombat,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options
    ),
  'combat-fight-comparison': (_sources, _options, _question) =>
    produceCombatComparisonEvidence(
      {
        serveCombat: _sources.serveCombat,
        serveSearchFights: _sources.serveSearchFights,
        getActiveCharacter: _sources.getActiveCharacter,
      },
      _options,
      _question
    ),
  general: () => Promise.resolve({ records: [], gaps: [] }),
}

// Re-export types for consumers
export type {
  EvidenceRecord,
  EvidenceOptions,
  EvidenceBatch,
  ClassifiedQuestion,
  PersonalEvidenceSources,
  PersonalEvidenceOptions,
  PersonalEvidenceResult,
} from './types'

export {
  classifyQuestion,
  matchesIntent,
} from './router'

export {
  produceCharacterEvidence,
} from './character'
export {
  produceGearEvidence,
} from './gear'
export {
  produceLootEvidence,
} from './loot'
export {
  produceKillsEvidence,
} from './kills'
export {
  produceBuffsEvidence,
} from './buffs'
export {
  produceTimersEvidence,
} from './timers'
export {
  produceProgressionEvidence,
} from './progression'
export {
  produceDeathsEvidence,
} from './deaths'
export {
  produceResistProcsEvidence,
} from './resistProcs'
export {
  producePetEvidence,
} from './pet'
export {
  produceCombatLastFightEvidence,
} from './combatLastFight'
export {
  produceCombatComparisonEvidence,
} from './combatComparison'