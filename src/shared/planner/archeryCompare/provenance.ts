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
  let highestTier = 0
  let highestPlace = 'owned'
  for (const fact of owned.facts) {
    const tier = fact.tier ?? 0
    if (tier > highestTier) {
      highestTier = tier
      highestPlace = fact.place
    }
  }
  return highestTier > 0 ? { tier: highestTier, place: highestPlace } : undefined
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
  if (preferEquipped && equippedBowKey && row.key === equippedBowKey && ownershipMap) {
    const owned = ownershipMap.get(row.key)
    if (owned?.facts.length) {
      const equippedFact = owned.facts.find(f => f.place === 'equipped')
      if (equippedFact?.tier !== undefined) {
        return { kind: 'equipped', tier: equippedFact.tier }
      }
    }
    // Fall back to name tier if available
    const nameTier = extractTierFromName(row.name)
    if (nameTier !== undefined) {
      return { kind: 'equipped', tier: nameTier }
    }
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
    case 'owned': {
      const owned = ownershipMap?.get(row.key)
      const ownedTier = getHighestOwnedTier(owned)
      return ownedTier
        ? { kind: 'owned', tier: ownedTier.tier, place: ownedTier.place }
        : { kind: 'unknown' }
    }
    case 'explicit':
      if (getBowDamage(row) !== undefined) {
        const explicitTier = extractTierFromName(row.name)
        if (explicitTier !== undefined) return { kind: 'explicit', tier: explicitTier }
      }
      return { kind: 'unknown' }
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
      // Manual arrow damage - use the entered value directly
      return {
        baseDamage,
        upgradedDamage: { kind: 'manual', value: provenance.damage, provenance },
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
      return {
        baseDamage,
        upgradedDamage: { kind: 'known', value: upgraded, provenance },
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
  return {
    kind: bowDamage.kind,
    value: bowDamage.value / bowDelay,
    provenance: bowDamage.provenance,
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
  return {
    kind: 'known',
    value: (bowDamage.value + arrowDamage.value) / bowDelay,
    provenance: bowDamage.provenance, // bow provenance is primary for combined ratio
  }
}

/** Compute combined range when both bow and arrow have reliable range. */
export function computeCombinedRange(
  bowRange: string | undefined,
  arrowRange: string | undefined,
  bowProvenance: TierProvenance,
  arrowProvenance: TierProvenance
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

  // Range scales by +10 per whole tier (per itemUpgrade.ts)
  // For combined range we need to know the tier - if unknown, we can't reliably compute
  if (bowProvenance.kind === 'unknown' || arrowProvenance.kind === 'unknown') {
    return {
      kind: 'unknown',
      value: 0,
      provenance: bowProvenance,
      reason: 'Cannot compute upgraded range without tier for both items',
    }
  }

  // Use the higher tier for range scaling (conservative)
  const getProvenanceTier = (prov: TierProvenance): number => {
    if (prov.kind === 'manual') return 0
    if ('tier' in prov) return (prov as { tier: number }).tier ?? 0
    return 0
  }
  const bowTier = getProvenanceTier(bowProvenance)
  const arrowTier = getProvenanceTier(arrowProvenance)
  const effectiveTier = Math.max(bowTier, arrowTier)

  return {
    kind: 'known',
    value: bowRangeNum + arrowRangeNum + 10 * effectiveTier,
    provenance: bowProvenance,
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
  const combinedRatio = computeCombinedRatio(bowResult.upgradedDamage, arrowResult.upgradedDamage, opts.bow.row.atkDelay)
  const combinedRange = computeCombinedRange(
    opts.bow.row.range,
    opts.arrow.row.range,
    opts.bow.provenance,
    opts.arrow.provenance
  )

  return {
    bowResult,
    arrowResult,
    bowOnlyRatio,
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