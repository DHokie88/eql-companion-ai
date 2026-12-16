// planner/archeryCompare/provenance.ts — TIER PROVENANCE RESOLUTION
//
// Pure logic for determining bow/arrow upgrade tiers with honest provenance.
// No silent zero, no invented tiers. Returns TaggedValue with explicit unknown.

import type { GearRow } from '../gear'
import type { OwnedFact, GearOwnershipMap } from './types'
import { upgradeStateForTier } from '../../itemUpgrade'
import { scaleDamage } from '../../itemUpgrade'
import type {
  TierProvenance,
  TaggedValue,
  ArcheryInput,
  ArcheryDamageResult,
} from './types'

/** Extract numeric DMG from GearRow stats. */
function getBowDamage(row: GearRow): number | undefined {
  return row.stats.DMG
}

/** Extract tier from item name (+N suffix). Returns undefined if no suffix. */
function extractTierFromName(name: string): number | undefined {
  const match = / \+(\d+)$/.exec(name.trim())
  return match ? Number(match[1]) : undefined
}

/** Get highest owned tier and its place from ownership facts. */
function getHighestOwnedTier(owned: { facts: readonly OwnedFact[] } | undefined): { tier: number; place: string } | undefined {
  if (!owned?.facts.length) return undefined
  let highestTier: number | undefined
  let highestPlace: string | undefined
  for (const fact of owned.facts) {
    // Only consider facts that have an explicit tier (tier can be 0, which is valid)
    // Missing tier (undefined) means the dump didn't state a tier — don't invent one.
    if (fact.tier !== undefined) {
      if (highestTier === undefined || fact.tier > highestTier) {
        highestTier = fact.tier
        highestPlace = fact.place
      }
    }
  }
  // Return only if we found at least one fact with an explicit tier
  if (highestTier !== undefined && highestPlace !== undefined) {
    return { tier: highestTier, place: highestPlace }
  }
  return undefined
}

/** Options for resolving bow provenance. */
interface BowProvenanceOptions {
  row: GearRow
  ownershipMap: GearOwnershipMap | null
  equippedBowKey: string | undefined
  simulatedTier: number | undefined
  preferEquipped: boolean
  /** User's selected provenance source from prefs. If set, honor this source exclusively. */
  userSelectedSource?: TierProvenance['kind']
}

/** Try to get explicit tier from item name. */
function tryExplicitTier(row: GearRow): TierProvenance | null {
  if (getBowDamage(row) !== undefined) {
    const explicitTier = extractTierFromName(row.name)
    if (explicitTier !== undefined) return { kind: 'explicit', tier: explicitTier }
  }
  return null
}

/** Try to get equipped tier from ownership map or name. */
function tryEquippedTier(opts: BowProvenanceOptions): TierProvenance | null {
  const { row, ownershipMap, equippedBowKey, preferEquipped } = opts
  if (!preferEquipped || !equippedBowKey || row.key !== equippedBowKey) return null
  // The dump's `equipped` fact is the strongest evidence of what is actually worn.
  const owned = ownershipMap?.get(row.key)
  const equippedFact = owned?.facts.find(f => f.place === 'equipped')
  if (equippedFact?.tier !== undefined) {
    return { kind: 'equipped', tier: equippedFact.tier }
  }
  // The name's +N is the only other evidence a worn item carries — honoured even when no dump
  // exists, so the `equipped` source is consistent with or without an inventory dump.
  const nameTier = extractTierFromName(row.name)
  if (nameTier !== undefined) {
    return { kind: 'equipped', tier: nameTier }
  }
  return null
}

/** Try to get owned tier from ownership map. */
function tryOwnedTier(ownershipMap: GearOwnershipMap | null, row: GearRow): TierProvenance | null {
  const owned = ownershipMap?.get(row.key)
  const ownedTier = getHighestOwnedTier(owned)
  if (ownedTier) return { kind: 'owned', tier: ownedTier.tier, place: ownedTier.place }
  return null
}

/** Try to get simulated tier. */
function trySimulatedTier(simulatedTier: number | undefined): TierProvenance | null {
  // Fix: allow tier 0 (simulated tier 0 is valid, not undefined)
  if (simulatedTier !== undefined) {
    return { kind: 'simulated', tier: simulatedTier }
  }
  return null
}

/** Resolve provenance for a user-selected source (exclusive, no inference). */
function resolveByUserSource(
  source: TierProvenance['kind'],
  opts: BowProvenanceOptions
): TierProvenance {
  switch (source) {
    case 'simulated':
      return opts.simulatedTier !== undefined
        ? { kind: 'simulated', tier: opts.simulatedTier }
        : { kind: 'unknown' }
    case 'owned':
      return tryOwnedTier(opts.ownershipMap, opts.row) ?? { kind: 'unknown' }
    case 'equipped':
      return tryEquippedTier(opts) ?? { kind: 'unknown' }
    case 'explicit':
      return tryExplicitTier(opts.row) ?? { kind: 'unknown' }
    default:
      return { kind: 'unknown' }
  }
}

/** Resolve the best available provenance for a bow item. */
export function resolveBowProvenance(opts: BowProvenanceOptions): TierProvenance {
  // If user explicitly selected a provenance source, honor it exclusively (do not infer)
  if (opts.userSelectedSource) {
    return resolveByUserSource(opts.userSelectedSource, opts)
  }

  // Default: use priority chain when no user selection
  return (
    tryExplicitTier(opts.row) ??
    tryEquippedTier(opts) ??
    tryOwnedTier(opts.ownershipMap, opts.row) ??
    trySimulatedTier(opts.simulatedTier) ??
    { kind: 'unknown' }
  )
}

/** Options for resolving arrow provenance. */
interface ArrowProvenanceOptions {
  row: GearRow
  ownershipMap: GearOwnershipMap | null
  simulatedTier: number | undefined
  manualDamage: number | undefined
  /** User's selected provenance source from prefs. If set, honor this source exclusively. */
  userSelectedSource?: TierProvenance['kind']
}

/** Try to get equipped tier for an arrow from ownership map. */
function tryEquippedArrowTier(ownershipMap: GearOwnershipMap | null, row: GearRow): TierProvenance | null {
  const owned = ownershipMap?.get(row.key)
  const equippedFact = owned?.facts.find(f => f.place === 'equipped')
  if (equippedFact?.tier !== undefined) {
    return { kind: 'equipped', tier: equippedFact.tier }
  }
  // No equipped fact with tier — do NOT fall back to name +N.
  // The name's +N is not evidence that this specific arrow is equipped.
  // Unlike bows (where we know which bow is equipped by slot), we don't track
  // which arrow is in the AMMO slot, so we cannot assume the name's tier applies.
  return null
}

/** Try to get owned tier for an arrow from ownership map. */
function tryOwnedArrowTier(ownershipMap: GearOwnershipMap | null, row: GearRow): TierProvenance | null {
  const owned = ownershipMap?.get(row.key)
  const ownedTier = getHighestOwnedTier(owned)
  return ownedTier
    ? { kind: 'owned', tier: ownedTier.tier, place: ownedTier.place }
    : null
}

/** Try to get explicit tier for an arrow from item name. */
function tryExplicitArrowTier(row: GearRow): TierProvenance | null {
  if (getBowDamage(row) !== undefined) {
    const explicitTier = extractTierFromName(row.name)
    if (explicitTier !== undefined) return { kind: 'explicit', tier: explicitTier }
  }
  return null
}

/** Resolve provenance for an arrow using user-selected source (exclusive, no inference). */
function resolveArrowByUserSource(opts: ArrowProvenanceOptions): TierProvenance {
  const { userSelectedSource, ownershipMap, row, simulatedTier } = opts
  if (!userSelectedSource) return { kind: 'unknown' }

  switch (userSelectedSource) {
    case 'manual':
      // Manual is ONLY for synthetic selected counterpart, never for catalog arrows
      return { kind: 'unknown' }
    case 'simulated':
      return simulatedTier !== undefined
        ? { kind: 'simulated', tier: simulatedTier }
        : { kind: 'unknown' }
    case 'equipped':
      return tryEquippedArrowTier(ownershipMap, row) ?? { kind: 'unknown' }
    case 'owned':
      return tryOwnedArrowTier(ownershipMap, row) ?? { kind: 'unknown' }
    case 'explicit':
      return tryExplicitArrowTier(row) ?? { kind: 'unknown' }
    default:
      return { kind: 'unknown' }
  }
}

/** Resolve the best available provenance for an arrow item. */
export function resolveArrowProvenance(opts: ArrowProvenanceOptions): TierProvenance {
  // If user explicitly selected a provenance source, honor it exclusively (do not infer)
  if (opts.userSelectedSource) {
    return resolveArrowByUserSource(opts)
  }

  // Default: use priority chain when no user selection
  const { row, ownershipMap, simulatedTier, manualDamage } = opts

  // 1. Manual damage entry (highest priority when provided)
  if (manualDamage !== undefined) {
    return { kind: 'manual', damage: manualDamage }
  }

  // 2. Explicit tier from item name (rare for arrows)
  if (getBowDamage(row) !== undefined) {  // arrows have DMG in stats
    const explicitTier = extractTierFromName(row.name)
    if (explicitTier !== undefined) {
      return { kind: 'explicit', tier: explicitTier }
    }
  }

  // 3. Highest owned tier
  const owned = ownershipMap?.get(row.key)
  const ownedTier = getHighestOwnedTier(owned)
  if (ownedTier) {
    return { kind: 'owned', tier: ownedTier.tier, place: ownedTier.place }
  }

  // 4. Simulated tier
  // Fix: allow tier 0 (simulated tier 0 is valid)
  if (simulatedTier !== undefined) {
    return { kind: 'simulated', tier: simulatedTier }
  }

  // 5. Unknown — no evidence
  return { kind: 'unknown' }
}

/** Compute upgraded damage for an item given its provenance. */
export function computeUpgradedDamage(
  baseDamage: number | undefined,
  provenance: TierProvenance
): ArcheryDamageResult {
  if (baseDamage === undefined) {
    return {
      baseDamage: undefined,
      upgradedDamage: { kind: 'unknown', value: 0, provenance, reason: 'No base damage in item data' },
      appliedTier: undefined,
    }
  }

  switch (provenance.kind) {
    case 'manual': {
      // Manual arrow damage - use the entered value directly (user knows the actual value)
      return {
        baseDamage,
        upgradedDamage: { kind: 'known', value: provenance.damage, provenance },
        appliedTier: undefined,
      }
    }

    case 'explicit':
    case 'owned':
    case 'equipped':
    case 'simulated': {
      const tier = provenance.tier
      const state = upgradeStateForTier(tier)
      const upgraded = scaleDamage(baseDamage, state)
      // Inventory/tier source proves the TIER, not the in-game scaled damage.
      // EQL arrow scaling mechanics are undocumented — modeled damage is an ESTIMATE.
      return {
        baseDamage,
        upgradedDamage: {
          kind: 'estimate',
          value: upgraded,
          provenance,
          reason: `Modeled from ${provenance.kind} tier +${tier}; EQL arrow scaling undocumented`,
        },
        appliedTier: tier,
      }
    }

    case 'unknown':
    default: {
      return {
        baseDamage,
        upgradedDamage: {
          kind: 'unknown',
          value: 0,
          provenance,
          reason: 'No tier information available - arrow scaling mechanics undocumented in EQL',
        },
        appliedTier: undefined,
      }
    }
  }
}

/** Compute bow-only damage ratio (bow damage / bow delay). */
export function computeBowOnlyRatio(
  bowDamage: TaggedValue,
  bowDelay: number | undefined
): TaggedValue {
  if (bowDelay === undefined || bowDelay <= 0) {
    return { kind: 'unknown', value: 0, provenance: bowDamage.provenance, reason: 'Bow delay not available' }
  }
  if (bowDamage.kind === 'unknown') {
    return { kind: 'unknown', value: 0, provenance: bowDamage.provenance, reason: bowDamage.reason }
  }
  const isEstimate = bowDamage.kind === 'estimate'
  return {
    kind: isEstimate ? 'estimate' : bowDamage.kind,
    value: bowDamage.value / bowDelay,
    provenance: bowDamage.provenance,
    reason: isEstimate ? 'Bow damage is a modeled estimate' : undefined,
  }
}

/** Compute combined archery ratio: (bow damage + arrow damage) / bow delay. */
export function computeCombinedRatio(
  bowDamage: TaggedValue,
  arrowDamage: TaggedValue,
  bowDelay: number | undefined
): TaggedValue {
  if (bowDelay === undefined || bowDelay <= 0) {
    return { kind: 'unknown', value: 0, provenance: bowDamage.provenance, reason: 'Bow delay not available' }
  }
  if (bowDamage.kind === 'unknown' || arrowDamage.kind === 'unknown') {
    const unknown = bowDamage.kind === 'unknown' ? bowDamage : arrowDamage
    return { kind: 'unknown', value: 0, provenance: unknown.provenance, reason: unknown.reason }
  }
  const isEstimate = bowDamage.kind === 'estimate' || arrowDamage.kind === 'estimate'
  return {
    kind: isEstimate ? 'estimate' : 'known',
    value: (bowDamage.value + arrowDamage.value) / bowDelay,
    provenance: bowDamage.provenance, // bow provenance is primary for combined ratio
    reason: isEstimate ? 'Arrow damage is a modeled estimate' : undefined,
  }
}

/**
 * Total damage: upgraded bow DMG + upgraded arrow DMG — the numerator of the combined ratio.
 * Unknown if either side is unknown. Estimate if either side is estimate (never collapses to known).
 */
export function computeTotalDamage(bowDamage: TaggedValue, arrowDamage: TaggedValue): TaggedValue {
  if (bowDamage.kind === 'unknown') {
    return { kind: 'unknown', value: 0, provenance: bowDamage.provenance, reason: bowDamage.reason }
  }
  if (arrowDamage.kind === 'unknown') {
    return { kind: 'unknown', value: 0, provenance: arrowDamage.provenance, reason: arrowDamage.reason }
  }
  const isEstimate = bowDamage.kind === 'estimate' || arrowDamage.kind === 'estimate'
  return {
    kind: isEstimate ? 'estimate' : 'known',
    value: bowDamage.value + arrowDamage.value,
    provenance: bowDamage.provenance,
    reason: isEstimate ? 'One or both components are modeled estimates' : undefined,
  }
}

/**
 * Compute combined range when both bow and arrow have reliable range.
 *
 * HONESTY CONSTRAINT (Bobby / PO): the EQL arrow-range scaling semantics are UNDOCUMENTED — the
 * committed scaling engine scales weapon RANGE by +10/tier but never states that AMMO range does,
 * and the research (t_a2f50122) found no source proving arrows upgrade by bow tier. We therefore
 * NEVER present `bowRange + arrowRange + 10 * tier` as a `known` value. When both base ranges are
 * single numbers we return the plain SUM of the two BASE ranges as a `derived` value (addition of
 * two stated numbers is arithmetic, not a scaling claim); any tier-scaled or single-sided case is
 * `unknown` with a reason. This keeps the column honest instead of inventing a verified number.
 */
export function computeCombinedRange(
  bowRange: string | undefined,
  arrowRange: string | undefined,
  bowProvenance: TierProvenance
): TaggedValue {
  const parseRange = (range: string | undefined): number | undefined => {
    if (!range) return undefined
    const match = /^\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(range)
    return match ? Number(match[1]) : undefined
  }

  const bowRangeNum = parseRange(bowRange)
  const arrowRangeNum = parseRange(arrowRange)

  if (bowRangeNum === undefined || arrowRangeNum === undefined) {
    return {
      kind: 'unknown',
      value: 0,
      provenance: bowProvenance,
      reason: 'One or both ranges unavailable or not a single number',
    }
  }

  // Both base ranges are stated single numbers: report their plain sum as DERIVED (arithmetic on two
  // stated values). We deliberately do NOT apply any tier scaling to the sum, because arrow-range
  // scaling is not documented in the committed engine or the EQL research — presenting a tier-scaled
  // total as `known` would be an invented verification. The caller may still choose to display this
  // derived figure; it is labelled `derived`, never `known`.
  return {
    kind: 'derived',
    value: bowRangeNum + arrowRangeNum,
    provenance: bowProvenance,
    reason: 'Sum of stated base ranges; arrow-range tier scaling is undocumented in EQL',
  }
}

/** Full computation for a bow+arrow pair. */
export interface ComputePairOptions {
  bow: ArcheryInput
  arrow: ArcheryInput
  equippedBowBaseline?: {
    combinedRatio: TaggedValue
  }
}

export function computeArcheryPair(opts: ComputePairOptions): {
  bowResult: ArcheryDamageResult
  arrowResult: ArcheryDamageResult
  bowOnlyRatio: TaggedValue
  totalDamage: TaggedValue
  combinedRatio: TaggedValue
  combinedRange: TaggedValue
  inputs: {
    bowDamage: TaggedValue
    arrowDamage: TaggedValue
    bowDelay: number | undefined
    bowRange: string | undefined
    arrowRange: string | undefined
  }
} {
  const bowResult = computeUpgradedDamage(opts.bow.row.dmg, opts.bow.provenance)
  const arrowResult = computeUpgradedDamage(opts.arrow.row.dmg, opts.arrow.provenance)

  const bowOnlyRatio = computeBowOnlyRatio(bowResult.upgradedDamage, opts.bow.row.atkDelay)
  const totalDamage = computeTotalDamage(bowResult.upgradedDamage, arrowResult.upgradedDamage)
  const combinedRatio = computeCombinedRatio(bowResult.upgradedDamage, arrowResult.upgradedDamage, opts.bow.row.atkDelay)
  const combinedRange = computeCombinedRange(
    opts.bow.row.range,
    opts.arrow.row.range,
    opts.bow.provenance
  )

  return {
    bowResult,
    arrowResult,
    bowOnlyRatio,
    totalDamage,
    combinedRatio,
    combinedRange,
    inputs: {
      bowDamage: bowResult.upgradedDamage,
      arrowDamage: arrowResult.upgradedDamage,
      bowDelay: opts.bow.row.atkDelay,
      bowRange: opts.bow.row.range,
      arrowRange: opts.arrow.row.range,
    },
  }
}

/** Compute upgraded damage for a GearRow (used by renderer). */
export function computeUpgradedDamageForRow(row: { stats: { DMG?: number } }, provenance: TierProvenance): ArcheryDamageResult {
  const baseDamage = row.stats.DMG
  if (baseDamage === undefined) {
    return { baseDamage: undefined, upgradedDamage: { kind: 'unknown', value: 0, provenance, reason: 'No base damage' }, appliedTier: undefined }
  }
  return computeUpgradedDamage(baseDamage, provenance)
}