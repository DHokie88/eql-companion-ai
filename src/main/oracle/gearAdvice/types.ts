// ============================================================================
// gearAdvice types — the evidence contract, the dependency seam, and the run
// context every step writes through.
//
// TWO LAWS THIS FILE EXISTS TO KEEP:
//   1. A dependency answer is either real data plus the source it came from,
//      or an exact gap (source + reason). There is no third answer: a missing
//      runtime source is DISCLOSED, never fabricated and never silently empty.
//   2. The pure in-app modules (epics, upgradeFinder, optimizer, wornSet,
//      gearScale, aaPlanner, progressionStats, skyQuest*, lootDisposition,
//      questProgress, gearIndex) are called DIRECTLY by the pipeline, not
//      through deps: they are deterministic functions of committed data and
//      injected runtime facts, so injection would only duplicate them. The
//      deps seam exists for the RUNTIME sources only (session, outputs,
//      store, corpus, engine/renderer-owned snapshots).
// ============================================================================

import type { ClassAbbr, ComboSnap } from '../../../shared/classCombo'
import type { LootDisposition } from '../../../shared/logEvents'
import type { AaCatalogData } from '../../../shared/aaCatalog'
import type { AaLedgerLike, AaPlanContext, AaPlanStep } from '../../../shared/aaPlanner'
import type { LoadedInventoryDump } from '../../outputs/index'
import type { ExaltPlan } from '../../../shared/planner/types'
import type { GearIndexPayload } from '../../../shared/planner/gear'
import type { GearSet } from '../../../shared/planner/gearSet'
import type { HeldCounts, ProgressState } from '../../../shared/progressState'
import type { ProgressionSnap } from '../../../shared/progressionTypes'
import type { QuestData } from '../../../shared/questTypes'
import type { SkyOverlayPayload } from '../../../shared/skyQuestOverlay'
import type { WishList } from '../../../shared/planner/wishlist'
import type { WornFocus } from '../../../shared/wornFocus'
import type { CharacterRef, LevelingSnap } from '../../../shared/types'
import type { InventoryHost } from '../../../shared/planner/inventorySlots'
import type { GearEvidenceFacts } from './facts'
import type { GearEvidenceRecord } from './records'

/** Evidence kind: character, client, history, web, notes. */
export type EvidenceKind = 'character' | 'client' | 'history' | 'web' | 'notes'

/** A dependency answer: real value + source, or an exact, disclosed gap. */
export type DepOutcome<T> =
  | { status: 'ok'; value: T; source: string }
  | { status: 'unavailable'; source: string; reason: string }

export function depOk<T>(value: T, source: string): DepOutcome<T> {
  return { status: 'ok', value, source }
}

export function depGap<T>(source: string, reason: string): DepOutcome<T> {
  return { status: 'unavailable', source, reason }
}

/** The projection of `outputStatus('inventory')` this pipeline reads. */
export interface DumpStatusFact {
  path: string | null
  updatedAt: string | null
}

/** The three saved planner documents, read together (they share one charId). */
export interface PlanFacts {
  gearSets: GearSet[]
  exaltPlans: ExaltPlan[]
  wishlist: WishList
}

/** Engine history is useful independently of the renderer-only plan and respec history. */
export type LoggedAa = Pick<LevelingSnap, 'aaGains' | 'aaSpends'>
export type AaRuntimeState = LoggedAa | AaPlanState

interface AaPlanState {
  ledger: readonly AaLedgerLike[]
  stated: Readonly<Record<string, number>>
  planSteps: readonly AaPlanStep[]
  ctx: AaPlanContext
}

/** One loot-lane row as far as the disposition predicates care. */
export interface LootRowFact {
  name: string
  disposition?: LootDisposition
}

/** The classes on record, and where they came from (or that they are unknown). */
export interface ClassEvidence {
  classes: ClassAbbr[]
  /** Engine slot provenance and resolution coverage. */
  provenance: string
}

/** What the equipped step derived from the dump, shared with later steps. */
export interface EquippedEvidence {
  hosts: readonly InventoryHost[]
  heldCounts: HeldCounts
  loadedAt: string | null
  path: string | null
  /** distinct item keys the ownership fold counted */
  ownedKeys: number
  /** keyring categories the fold left uncounted, named in the record */
  uncountedRings: readonly string[]
}

/** The run context: facts (memoized), the records, and the source/gap ledgers. */
export interface GearRun {
  readonly facts: GearEvidenceFacts
  readonly signal: AbortSignal
  readonly records: GearEvidenceRecord[]
  readonly sources: string[]
  readonly gaps: string[]
  equipped: EquippedEvidence | null
  add(record: GearEvidenceRecord, position?: 'front'): void
  used(source: string): void
  gap(source: string, reason: string): void
}

/**
 * The runtime sources. Every default implementation imports and calls the
 * real in-app module named in its source strings; when that module cannot load
 * in the current context (an Electron-only module graph evaluated outside the
 * app), the dep answers `unavailable` with the exact reason instead of
 * pretending the data is absent.
 */
export interface GearEvidenceDeps {
  /** src/main/session.ts: getActiveCharacter */
  getActiveCharacter(): Promise<DepOutcome<CharacterRef | null>>
  readActiveCombo(): Promise<DepOutcome<ComboSnap['current']>>
  /** src/main/session.ts: activeCharId */
  activeCharId(): Promise<DepOutcome<string>>
  /** src/main/outputs/index.ts: outputStatus('inventory') */
  outputStatus(): Promise<DepOutcome<DumpStatusFact>>
  /** src/main/outputs/index.ts: loadInventoryDump */
  loadInventoryDump(): Promise<DepOutcome<LoadedInventoryDump | null>>
  /** src/main/storePlans.ts: getGearSets, getExaltPlans, getWishlist */
  getPlans(): Promise<DepOutcome<PlanFacts>>
  /** src/main/store.ts: getProgress */
  getProgress(): Promise<DepOutcome<ProgressState>>
  /** src/main/planner/wornFocusCurrent.ts: currentWornFocus */
  currentWornFocus(): Promise<DepOutcome<WornFocus[]>>
  /**
   * src/main/planner/gearIndex.ts: buildGearIndex over the bundled (and, when
   * loaded, wiki-merged) item corpus — the same loader shape
   * src/main/ipc/planner.ts uses.
   */
  readGearIndex(): Promise<DepOutcome<GearIndexPayload>>
  /** the bundled quests.json catalog (src/main/data/bundledJson) */
  loadQuestCatalog(): Promise<DepOutcome<QuestData>>
  /** the committed AA catalog snapshot (renderer data, bundled like catalog.ts reads it) */
  loadAaCatalog(): Promise<DepOutcome<AaCatalogData>>
  /** Engine AA history or full planner inputs when available. */
  readAaState(): Promise<DepOutcome<AaRuntimeState>>
  /** the engine progression fold's ProgressionSnap: rangeStats input */
  readProgressionSnap(): Promise<DepOutcome<ProgressionSnap>>
  /** renderer-owned Sky overlay rows (eq.skyOverlay.rows): orderSkyOverlayRows input */
  readSkyRows(): Promise<DepOutcome<SkyOverlayPayload>>
  /** engine loot lane rows: isKept/isAcquisition input */
  readLootRows(): Promise<DepOutcome<readonly LootRowFact[]>>
}

/** Re-exported so consumers can import the record shape from one place. */
export type { GearEvidenceRecord } from './records'