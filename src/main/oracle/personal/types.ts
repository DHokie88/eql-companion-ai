// ============================================================================
// personal/types.ts — Types for the personal evidence oracle
// ============================================================================
//
// This module defines the return shape for personalEvidence: a plain record with
// stable IDs, ISO dates, and attribution. No private chat, no raw/uncapped JSON,
// bounded aggregates only. Every record carries its kind so callers can sort/filter.
// REAL shared types are imported from src/shared/* so tsc enforces exact field matching.

import type { CharacterRef } from '../../../shared/types'
import type { CharacterSnap } from '../../../shared/characterTypes'
import type { LevelStatement, CurrentLevelRead } from '../../../shared/currentLevel'
import type { ComboSnap, ComboInterval, ComboCorrection, ClassAbbr } from '../../../shared/classCombo'
import type { CharacterSheet } from '../../../shared/characterSheet'
import type { LoadoutBook, CharacterLoadout } from '../../../shared/loadouts'
import type { KillMap, KillInfo, KillsSnap, TierRun, KillTierRun } from '../../../shared/kills'
import type { BuffsSnap, ActiveBuff, BuffClass } from '../../../shared/buffTypes'
import type { DeathSnap, DeathRecap, DeathRecapHit } from '../../../shared/deathTypes'
import type { ProgressionSnap } from '../../../shared/progressionTypes'
import type { LevelingSnap } from '../../../shared/types'
import type { RespawnSnap, RespawnRow, RespawnCandidate } from '../../../shared/respawn'
import type { CombatSnapshot, SegmentView, SegmentSummary } from '../../../shared/combat'
import type { FightSearchResult } from '../../../shared/combat'
import type { BuffTimersSnap, CcHold, CcEnd, BuffTimerRow } from '../../../shared/buffTimers'
import type { SpellLockoutsSnap } from '../../../shared/spellLockouts'
import type { InventoryDump } from '../../../shared/outputs/inventory'
import type { LootEvent, ModuleSnapshot } from '../../../shared/types'

/** The five evidence kinds the oracle returns. */
export type EvidenceKind = 'character' | 'client' | 'history' | 'web' | 'notes'

/** One evidence record returned by personalEvidence. */
export interface EvidenceRecord {
  /** Discriminant for grouping and routing. */
  kind: EvidenceKind
  /** Human-readable title for the card/row. */
  title: string
  /** The evidence text — what the user reads. No em/en dashes. */
  text: string
  /** Where this came from: module name, log line, wiki, computation, etc. */
  attribution: string
  /** ISO timestamp when the evidence was generated/observed, or null if timeless. */
  date: string | null
  /** Optional URL for web/wiki sources. */
  url: string | null
  /** Stable ID unique within its kind (e.g. "character:level", "history:fight-3"). */
  id: string
}

/** Options controlling evidence production. */
export interface EvidenceOptions {
  /** Abort signal for cancellation. */
  signal?: AbortSignal
  /** Maximum number of records to return (default: no limit). */
  maxRecords?: number
  /** Only return records of these kinds. */
  kinds?: EvidenceKind[]
}

/** Internal context passed between evidence producers. */
export interface EvidenceContext {
  /** The active character reference (name + server + logPath). */
  character: CharacterRef | null
  /** ISO timestamp of when this context was captured. */
  capturedAt: string
  /** Whether the engine is currently serving (live). */
  engineLive: boolean
  /** Staleness note if data is known stale. */
  staleNote: string | null
}

/** A question classified by the router. */
export interface ClassifiedQuestion {
  /** The original question text. */
  original: string
  /** Normalized lowercase question for matching. */
  normalized: string
  /** Primary intent category. */
  intent: QuestionIntent
  /** Extracted entities (mob names, spell names, zone names, etc.). */
  entities: ExtractedEntities
}

/** High-level question intents. */
export type QuestionIntent =
  | 'clarification'          // ambiguous next step
  | 'personal-unknown'       // personal topic with no suitable reader
  | 'character-summary'      // level, class, combo, zone
  | 'gear'                   // equipped slots, bags, bank
  | 'loot'                   // recent loot, notable drops
  | 'kills'                  // kill counts, boss kills
  | 'buffs'                  // active buffs, durations
  | 'timers'                 // respawn timers, buff timers
  | 'progression'            // AA, leveling, XP
  | 'deaths'                 // recent deaths, recaps
  | 'resist-procs'           // resist rates, proc analytics
  | 'pet'                    // pet info, charm status
  | 'combat-best-dps'        // highest personal fight DPS
  | 'combat-last-fight'      // last fight DPS/details
  | 'combat-fight-comparison' // compare recent fights
  | 'general'                // fallback

/** Entities extracted from the question. */
export interface ExtractedEntities {
  /** Mob/npc names mentioned. */
  mobs: string[]
  /** Spell/ability names mentioned. */
  spells: string[]
  /** Zone names mentioned. */
  zones: string[]
  /** Item names mentioned. */
  items: string[]
  /** Time ranges mentioned (e.g. "last hour", "today"). */
  timeRanges: string[]
}

/** Result of producing evidence for one intent. */
export interface EvidenceBatch {
  records: EvidenceRecord[]
  /** Any gaps or staleness warnings for this batch. */
  gaps: string[]
}

/** Source adapters required by personalEvidence. */
export interface PersonalEvidenceSources {
  /** Module snapshot reader (module.snapshot) */
  serveModule: (moduleId: string) => Promise<ModuleSnapshot | null>
  /** Module snapshot reader with projection (module.snapshot with only) */
  serveModuleOnly: (moduleId: string, only: readonly string[]) => Promise<ModuleSnapshot | null>
  /** Combat snapshot reader (combat.snapshot) */
  serveCombat: (opts?: { maxSegments?: number; selectedId?: string }) => Promise<CombatSnapshot>
  /** Fight search reader (combat.searchFights) */
  serveSearchFights: (query: string, limit: number | undefined) => Promise<FightSearchResult>
  /** Active character reference */
  getActiveCharacter: () => CharacterRef | null
  /** Character sheet builder (from inventory dump) */
  buildCharacterSheet: () => Promise<CharacterSheet | null>
  /** Inventory dump loader */
  loadInventoryDump: (characterName?: string, server?: string) => Promise<{
    path: string
    loadedAt: string
    dump: InventoryDump
  } | null>
  /** Loadout book reader */
  getLoadoutBook: (charId: string) => LoadoutBook
  /** Combo corrections reader */
  getComboCorrections: (charId: string) => ComboCorrection[]
  /** Matching loadout finder */
  matchingLoadout: (book: LoadoutBook, classes: readonly ClassAbbr[]) => CharacterLoadout | null
}

/** Options for personalEvidence. */
export interface PersonalEvidenceOptions extends EvidenceOptions {
  /** Maximum total records across all producers. */
  maxTotalRecords?: number
}

/** Result of personalEvidence. */
export interface PersonalEvidenceResult {
  records: EvidenceRecord[]
  gaps: string[]
  classified: ClassifiedQuestion
}

// Re-export real shared types for consumers
export type {
  CharacterRef,
  CharacterSnap,
  LevelStatement,
  CurrentLevelRead,
  ComboSnap,
  ComboInterval,
  ComboCorrection,
  ClassAbbr,
  CharacterSheet,
  LoadoutBook,
  CharacterLoadout,
  KillMap,
  KillInfo,
  KillsSnap,
  TierRun,
  KillTierRun,
  BuffsSnap,
  ActiveBuff,
  BuffClass,
  DeathSnap,
  DeathRecap,
  DeathRecapHit,
  ProgressionSnap,
  LevelingSnap,
  RespawnSnap,
  RespawnRow,
  RespawnCandidate,
  CombatSnapshot,
  SegmentView,
  SegmentSummary,
  FightSearchResult,
  BuffTimersSnap,
  CcHold,
  CcEnd,
  SpellLockoutsSnap,
  InventoryDump,
  BuffTimerRow,
  LootEvent,
  ModuleSnapshot,
}

export {
  classifyQuestion,
  matchesIntent,
} from './router'