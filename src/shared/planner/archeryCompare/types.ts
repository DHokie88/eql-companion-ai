// planner/archeryCompare/types.ts — ARCHERY COMPARE SHARED TYPES
//
// Pure, deterministic types for the Archery Compare feature. No React, no IPC,
// no storage. Consumed by the renderer feature and tested under node:test.

/** Which slot the item occupies — bows are RANGE, arrows are AMMO. */
export type ArcherySlot = 'RANGE' | 'AMMO'

/** Where an owned copy is located (from inventory dump). */
export type OwnershipPlace = 'equipped' | 'inventory' | 'bank' | 'sharedBank' | 'personalDepot' | 'keyring' | 'unknown'

/** One (place, +N) pair the dump states, and how many copies it states there. */
export interface OwnedFact {
  place: OwnershipPlace
  /** the ` +N` the name stated. ABSENT means it stated none — never `+0` (phase 1's rule). */
  tier?: number
  count: number
}

/** Everything this app can say about one candidate item's ownership. */
export interface GearOwnership {
  /** the WEARABLE copies, grouped — exaltation rows are not among them */
  facts: readonly OwnedFact[]
  /** how many `<Item> (Exaltation)` rows the dump names — the gem, not the item */
  exaltations: number
  /** the dump names at least one wearable copy */
  owned: boolean
  /** the log says this item was looted at some point this epoch */
  looted: boolean
  /** looted per the log, and the dump names no copy of it */
  lootedNotInDump: boolean
}

/** Map from item key to ownership info. */
export type GearOwnershipMap = ReadonlyMap<string, GearOwnership>

/** The tier input kind for bow or arrow. */
export type TierProvenance =
  | { kind: 'explicit'; tier: number }                    // item name carries +N
  | { kind: 'owned'; tier: number; place: string }       // highest owned copy
  | { kind: 'equipped'; tier: number }                   // currently equipped copy
  | { kind: 'simulated'; tier: number }                  // user-chosen simulation tier
  | { kind: 'manual'; damage: number }                   // manual arrow damage entry
  | { kind: 'unknown' }                                  // no evidence at all

/** A tagged tier/value result — never collapses unknown to zero. */
export interface TaggedValue {
  readonly kind: 'known' | 'estimate' | 'derived' | 'manual' | 'unknown'
  readonly value: number
  readonly provenance: TierProvenance
  readonly reason?: string  // present when kind === 'unknown' or 'estimate'
}

/** Input for one side of the comparison (bow or arrow). */
export interface ArcheryInput {
  /** The item row from the gear index. */
  readonly row: Readonly<{
    key: string
    name: string
    dmg?: number
    atkDelay?: number
    range?: string
    slot?: string
  }>
  /** The tier/upgrade state to apply. */
  readonly provenance: TierProvenance
}

/** Result of computing upgraded damage for one item. */
export interface ArcheryDamageResult {
  /** Base damage from the item data. */
  readonly baseDamage: number | undefined
  /** Upgraded damage after applying tier scaling. */
  readonly upgradedDamage: TaggedValue
  /** The tier that was applied (if known). */
  readonly appliedTier: number | undefined
}

/** The combined archery ratio calculation inputs. */
export interface ArcheryRatioInputs {
  readonly bowDamage: TaggedValue
  readonly arrowDamage: TaggedValue
  readonly bowDelay: number | undefined
  readonly bowRange: string | undefined
  readonly arrowRange: string | undefined
}

/** The complete Archery Compare result for one bow+arrow pair. */
export interface ArcheryCompareResult {
  /** The bow input and its computed damage. */
  readonly bow: ArcheryDamageResult
  /** The arrow input and its computed damage. */
  readonly arrow: ArcheryDamageResult
  /** Bow-only damage ratio (base or upgraded bow damage / bow delay). */
  readonly bowOnlyRatio: TaggedValue
  /** Combined ratio: (upgraded bow damage + upgraded arrow damage) / bow delay. */
  readonly combinedRatio: TaggedValue
  /** Combined range when both bow and arrow have reliable range values. */
  readonly combinedRange: TaggedValue
  /** Explicit calculation inputs for display. */
  readonly inputs: ArcheryRatioInputs
  /** Whether the equipped bow baseline is available for comparison. */
  readonly hasEquippedBaseline: boolean
  /** The equipped bow's combined ratio (if available). */
  readonly equippedBaselineRatio: TaggedValue | undefined
}

/** Sortable row for bow comparison table (one arrow pinned across bows). */
export interface BowCompareRow {
  readonly bowKey: string
  readonly bowName: string
  readonly bowDamage: number | undefined
  readonly bowDelay: number | undefined
  readonly bowRange: string | undefined
  readonly upgradedBowDamage: TaggedValue
  readonly upgradedArrowDamage: TaggedValue
  /** Upgraded bow DMG + upgraded arrow DMG — the numerator of the combined ratio. */
  readonly totalDamage: TaggedValue
  readonly bowOnlyRatio: TaggedValue
  readonly combinedRatio: TaggedValue
  readonly combinedRange: TaggedValue
  readonly equippedBaselineDiff: TaggedValue | undefined  // this bow's combinedRatio - equipped
  /** Provenance for display. */
  readonly bowProvenance: TierProvenance
  readonly arrowProvenance: TierProvenance
}

/** Sortable row for arrow comparison table (one bow pinned across arrows). */
export interface ArrowCompareRow {
  readonly arrowKey: string
  readonly arrowName: string
  readonly qualifiedDamage?: readonly import('../gear').GearQualifiedDamage[]
  readonly arrowDamage: number | undefined
  readonly arrowRange: string | undefined
  readonly upgradedBowDamage: TaggedValue
  readonly upgradedArrowDamage: TaggedValue
  /** Upgraded bow DMG + upgraded arrow DMG — the numerator of the combined ratio. */
  readonly totalDamage: TaggedValue
  /** The pinned bow's attack delay (the combined-ratio denominator), surfaced in arrow mode too. */
  readonly bowDelay: number | undefined
  /** Upgraded bow DMG / bow delay — the bow-only ratio, surfaced in arrow mode too. */
  readonly bowOnlyRatio: TaggedValue
  readonly combinedRatio: TaggedValue
  readonly combinedRange: TaggedValue
  readonly bowProvenance: TierProvenance
  readonly arrowProvenance: TierProvenance
}

/** Mode for the Archery Compare view. */
export type ArcheryCompareMode = 'bows' | 'arrows'

/** Filter state for archery compare (extends gear filters). */
export interface ArcheryCompareFilters {
  readonly eraOnly: boolean
  readonly ownedOnly: boolean
  readonly classes: readonly string[]
}

/** User preferences for archery compare (persisted separately from gear prefs). */
export interface ArcheryComparePrefs {
  readonly mode: ArcheryCompareMode
  readonly bowProvenance: TierProvenance
  readonly arrowProvenance: TierProvenance
  readonly sortKey: 'combinedRatio' | 'bowOnlyRatio' | 'arrowDamage' | 'name'
  readonly sortDir: 'asc' | 'desc'
  readonly showCombinedRange: boolean
}