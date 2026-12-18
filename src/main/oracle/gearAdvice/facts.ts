// ============================================================================
// gearAdvice facts — the memoized runtime-source accessors every step reads
// through. One dep call per fact per run: two steps asking for the character
// share one answer (and one source/gap entry), and a step can never observe a
// second, differently-answered read of the same source mid-run.
//
// Class evidence is DERIVED here from two real readers (the saved exaltation
// plans and the persisted loadout book), never invented: no stated classes is
// an empty list with empty provenance, and the steps that need classes say so.
// It reads them THROUGH the memoized accessors below, so a run that already
// asked for the plans or the progress does not ask a second time.
// ============================================================================

import type { ClassAbbr } from '../../../shared/classCombo'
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
  classEvidence(): Promise<ClassEvidence>
}

function memo<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null
  return (): Promise<T> => (pending ??= load())
}

export function makeFacts(deps: GearEvidenceDeps): GearEvidenceFacts {
  const plans = memo(() => deps.getPlans())
  const progress = memo(() => deps.getProgress())
  return {
    character: memo(() => deps.getActiveCharacter()),
    charId: memo(() => deps.activeCharId()),
    dump: memo(() => deps.loadInventoryDump()),
    dumpStatus: memo(() => deps.outputStatus()),
    plans,
    progress,
    wornFocus: memo(() => deps.currentWornFocus()),
    gearIndex: memo(() => deps.readGearIndex()),
    quests: memo(() => deps.loadQuestCatalog()),
    aaCatalog: memo(() => deps.loadAaCatalog()),
    aaState: memo(() => deps.readAaState()),
    snap: memo(() => deps.readProgressionSnap()),
    sky: memo(() => deps.readSkyRows()),
    lootRows: memo(() => deps.readLootRows()),
    classEvidence: memo(() => deriveClasses(plans(), progress()))
  }
}

/**
 * Classes on record, in evidence order: a saved exaltation plan states the
 * loadout a plan was built for; the loadout book states the saved loadouts.
 * Neither is a guess, and an empty result is the honest 'unknown'.
 */
async function deriveClasses(
  plans: Promise<DepOutcome<PlanFacts>>,
  progress: Promise<DepOutcome<ProgressState>>
): Promise<ClassEvidence> {
  const [planFacts, progressState] = await Promise.all([plans, progress])
  return classesFrom(planFacts, progressState)
}

function classesFrom(
  plans: DepOutcome<PlanFacts>,
  progress: DepOutcome<ProgressState>
): ClassEvidence {
  if (plans.status === 'ok') {
    const fromPlan = firstStated(plans.value.exaltPlans.map((plan) => plan.classes))
    if (fromPlan !== null) return { classes: fromPlan, provenance: 'saved exaltation plan' }
  }
  if (progress.status === 'ok') {
    const book = progress.value.loadoutBook
    if (book !== undefined) {
      const fromBook = firstStated(book.loadouts.map((loadout) => loadout.classes))
      if (fromBook !== null) return { classes: fromBook, provenance: 'loadout book' }
    }
  }
  return { classes: [], provenance: '' }
}

function firstStated(lists: readonly (readonly ClassAbbr[])[]): ClassAbbr[] | null {
  for (const classes of lists) {
    if (classes.length > 0) return capClasses(classes)
  }
  return null
}

function capClasses(classes: readonly ClassAbbr[]): ClassAbbr[] {
  return classes.slice(0, 3)
}