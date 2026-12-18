// ============================================================================
// gearAdvice facts — the memoized runtime-source accessors every step reads
// through. One dep call per fact per run: two steps asking for the character
// share one answer (and one source/gap entry), and a step can never observe a
// second, differently-answered read of the same source mid-run.
// ============================================================================

import { resolvedClasses, type ComboSnap } from '../../../shared/classCombo'
import { depGap, depOk } from './types'
import type { ProgressState } from '../../../shared/progressState'
import type { GearIndexPayload } from '../../../shared/planner/gear'
import type { ProgressionSnap } from '../../../shared/progressionTypes'
import type { QuestData } from '../../../shared/questTypes'
import type { SkyOverlayPayload } from '../../../shared/skyQuestOverlay'
import type { WornFocus } from '../../../shared/wornFocus'
import type { AaCatalogData } from '../../../shared/aaCatalog'
import type { CharacterRef } from '../../../shared/types'
import type { LoadedInventoryDump } from '../../outputs/index'
import type {
  AaRuntimeState,
  ClassEvidence,
  DepOutcome,
  DumpStatusFact,
  GearEvidenceDeps,
  LootRowFact,
  PlanFacts
} from './types'

export interface GearEvidenceFacts {
  character(): Promise<DepOutcome<CharacterRef | null>>
  charId(): Promise<DepOutcome<string>>
  dump(): Promise<DepOutcome<LoadedInventoryDump | null>>
  dumpStatus(): Promise<DepOutcome<DumpStatusFact>>
  plans(): Promise<DepOutcome<PlanFacts>>
  progress(): Promise<DepOutcome<ProgressState>>
  wornFocus(): Promise<DepOutcome<WornFocus[]>>
  gearIndex(): Promise<DepOutcome<GearIndexPayload>>
  quests(): Promise<DepOutcome<QuestData>>
  aaCatalog(): Promise<DepOutcome<AaCatalogData>>
  aaState(): Promise<DepOutcome<AaRuntimeState>>
  snap(): Promise<DepOutcome<ProgressionSnap>>
  sky(): Promise<DepOutcome<SkyOverlayPayload>>
  lootRows(): Promise<DepOutcome<readonly LootRowFact[]>>
  classEvidence(): Promise<DepOutcome<ClassEvidence>>
}

function memo<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null
  return (): Promise<T> => (pending ??= load())
}

export function makeFacts(deps: GearEvidenceDeps): GearEvidenceFacts {
  const character = memo(() => deps.getActiveCharacter())
  /**
   * Character-linked reads share one identity, including the dump and its date.
   * Gating applies only to a confirmed absent character (ok + null): that is a
   * privacy boundary, so the read is skipped and disclosed. A failed character
   * read is unknown, not absent - the read still runs and its own source gap is
   * disclosed, so an all-gaps run names every source it could not reach.
   */
  const active = async <T>(read: () => Promise<DepOutcome<T>>): Promise<DepOutcome<T>> => {
    const who = await character()
    if (who.status === 'ok' && !who.value) return depGap(who.source, 'no active character for engine evidence')
    return read()
  }
  return {
    character,
    charId: memo(() => deps.activeCharId()),
    dump: memo(() => active(() => deps.loadInventoryDump())),
    dumpStatus: memo(() => active(() => deps.outputStatus())),
    plans: memo(() => active(() => deps.getPlans())),
    progress: memo(() => active(() => deps.getProgress())),
    wornFocus: memo(() => active(() => deps.currentWornFocus())),
    gearIndex: memo(() => deps.readGearIndex()),
    quests: memo(() => deps.loadQuestCatalog()),
    aaCatalog: memo(() => deps.loadAaCatalog()),
    aaState: memo(() => active(() => deps.readAaState())),
    snap: memo(() => active(() => deps.readProgressionSnap())),
    sky: memo(() => deps.readSkyRows()),
    lootRows: memo(() => active(() => deps.readLootRows())),
    classEvidence: memo(async () => deriveClasses(await active(() => deps.readActiveCombo())))
  }
}

/** Saved plans and loadouts are targets, never evidence of what is active. */
function deriveClasses(combo: DepOutcome<ComboSnap['current']>): DepOutcome<ClassEvidence> {
  if (combo.status !== 'ok') return combo
  const current = combo.value
  if (!current) return depGap(combo.source, 'no active combo is available')
  const classes = resolvedClasses(current)
  if (!classes.length) return depGap(combo.source, 'no active combo slots have resolved classes')
  const origins = new Set(current.slots.filter(slot => slot.candidates.length === 1).map(slot => slot.provenance))
  const provenance = `active combo (${[...origins].join(', ')}; ${classes.length} of ${current.slots.length} slots resolved)`
  return depOk({ classes, provenance }, combo.source)
}