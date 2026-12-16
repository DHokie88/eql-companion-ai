// archeryCompare.provenance.test.mts — UNIT TESTS for archery compare provenance & math

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveBowProvenance,
  resolveArrowProvenance,
  computeUpgradedDamage,
  computeBowOnlyRatio,
  computeCombinedRatio,
  computeCombinedRange,
  computeArcheryPair,
  computeUpgradedDamageForRow,
} from '../src/shared/planner/archeryCompare/provenance.ts'
import {
  type TierProvenance,
  type TaggedValue,
  type ArcheryInput,
} from '../src/shared/planner/archeryCompare/index.ts'
import type { GearRow } from '../src/shared/planner/gear.ts'
import type { GearOwnership } from '../src/shared/planner/archeryCompare/types.ts'

// ---- fixtures ---------------------------------------------------------------------------

const MOCK_BOW_ROW = {
  key: 'test-bow',
  name: 'Test Bow',
  dmg: 20,
  atkDelay: 26,
  range: '150',
  slots: ['RANGE'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: 'Archery',
  rangeText: undefined,
  stats: { DMG: 20, DELAY: 26, RANGE: 150 },
  verifiedBaseStats: undefined,
  effects: [],
  voidSynth: undefined,
  accuracySource: undefined,
  wikiSources: undefined,
  searchKey: 'test bow',
} as unknown as GearRow

const MOCK_ARROW_ROW = {
  key: 'test-arrow',
  name: 'Test Arrow',
  dmg: 5,
  atkDelay: undefined,
  range: '100',
  slots: ['AMMO'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: undefined,
  rangeText: undefined,
  stats: { DMG: 5, RANGE: 100 },
  verifiedBaseStats: undefined,
  effects: [],
  voidSynth: undefined,
  accuracySource: undefined,
  wikiSources: undefined,
  searchKey: 'test arrow',
} as unknown as GearRow

const MOCK_OWNERSHIP_MAP = new Map<string, GearOwnership>([
  ['test-bow', {
    facts: [
      { place: 'equipped', tier: 2, count: 1 },
      { place: 'inventory', tier: 1, count: 1 },
    ],
    exaltations: 0,
    owned: true,
    looted: true,
    lootedNotInDump: false,
  }],
  ['test-arrow', {
    facts: [
      { place: 'inventory', tier: 3, count: 10 },
    ],
    exaltations: 0,
    owned: true,
    looted: true,
    lootedNotInDump: false,
  }],
])

// ---- tests ------------------------------------------------------------------------------

test('resolveBowProvenance: explicit tier from name wins', () => {
  const bow = { ...MOCK_BOW_ROW, name: 'Test Bow +3' }
  const prov = resolveBowProvenance({ row: bow, ownershipMap: MOCK_OWNERSHIP_MAP, equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'explicit', tier: 3 })
})

test('resolveBowProvenance: equipped bow when preferred and no explicit tier', () => {
  const bow = { ...MOCK_BOW_ROW, name: 'Test Bow' }
  const prov = resolveBowProvenance({ row: bow, ownershipMap: MOCK_OWNERSHIP_MAP, equippedBowKey: 'test-bow', simulatedTier: undefined, preferEquipped: true })
  assert.deepEqual(prov, { kind: 'equipped', tier: 2 })  // equipped tier from ownership map
})

test('resolveBowProvenance: owned tier when no explicit/equipped', () => {
  const bow = { ...MOCK_BOW_ROW, name: 'Test Bow' }
  const prov = resolveBowProvenance({ row: bow, ownershipMap: MOCK_OWNERSHIP_MAP, equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'owned', tier: 2, place: 'equipped' })
})

test('resolveBowProvenance: simulated tier when no ownership', () => {
  const bow = { ...MOCK_BOW_ROW, name: 'Test Bow' }
  const prov = resolveBowProvenance({ row: bow, ownershipMap: null, equippedBowKey: undefined, simulatedTier: 4, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'simulated', tier: 4 })
})

test('resolveBowProvenance: unknown when no evidence', () => {
  const bow = { ...MOCK_BOW_ROW, name: 'Test Bow' }
  const prov = resolveBowProvenance({ row: bow, ownershipMap: null, equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('resolveArrowProvenance: manual damage wins', () => {
  const arrow = { ...MOCK_ARROW_ROW, name: 'Test Arrow' }
  const prov = resolveArrowProvenance({ row: arrow, ownershipMap: MOCK_OWNERSHIP_MAP, simulatedTier: undefined, manualDamage: 7 })
  assert.deepEqual(prov, { kind: 'manual', damage: 7 })
})

test('resolveArrowProvenance: explicit tier from name', () => {
  const arrow = { ...MOCK_ARROW_ROW, name: 'Test Arrow +2' }
  const prov = resolveArrowProvenance({ row: arrow, ownershipMap: MOCK_OWNERSHIP_MAP, simulatedTier: undefined, manualDamage: undefined })
  assert.deepEqual(prov, { kind: 'explicit', tier: 2 })
})

test('resolveArrowProvenance: owned tier', () => {
  const arrow = { ...MOCK_ARROW_ROW, name: 'Test Arrow' }
  const prov = resolveArrowProvenance({ row: arrow, ownershipMap: MOCK_OWNERSHIP_MAP, simulatedTier: undefined, manualDamage: undefined })
  assert.deepEqual(prov, { kind: 'owned', tier: 3, place: 'inventory' })
})

test('resolveArrowProvenance: simulated tier', () => {
  const arrow = { ...MOCK_ARROW_ROW, name: 'Test Arrow' }
  const prov = resolveArrowProvenance({ row: arrow, ownershipMap: null, simulatedTier: 4, manualDamage: undefined })
  assert.deepEqual(prov, { kind: 'simulated', tier: 4 })
})

test('resolveArrowProvenance: unknown when no evidence', () => {
  const arrow = { ...MOCK_ARROW_ROW, name: 'Test Arrow' }
  const prov = resolveArrowProvenance({ row: arrow, ownershipMap: null, simulatedTier: undefined, manualDamage: undefined })
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('computeUpgradedDamage: known tier applies scaleDamage', () => {
  const result = computeUpgradedDamage(20, { kind: 'simulated', tier: 2 })
  assert.equal(result.baseDamage, 20)
  assert.equal(result.appliedTier, 2)
  assert.equal(result.upgradedDamage.kind, 'estimate')
  // At tier 2 (full=2, fraction=0): effectiveLevel = 2, damage = 20 + floor(20 * 2 / 10) = 24
  assert.equal(result.upgradedDamage.value, 24)
  assert.ok(result.upgradedDamage.reason?.includes('Modeled from simulated tier'))
})

test('computeUpgradedDamage: manual returns entered damage', () => {
  const result = computeUpgradedDamage(20, { kind: 'manual', damage: 99 })
  assert.equal(result.upgradedDamage.kind, 'known')
  assert.equal(result.upgradedDamage.value, 99)
  assert.equal(result.appliedTier, undefined)
})

test('computeUpgradedDamage: unknown returns unknown with reason', () => {
  const result = computeUpgradedDamage(20, { kind: 'unknown' })
  assert.equal(result.upgradedDamage.kind, 'unknown')
  assert.equal(result.upgradedDamage.value, 0)
  assert.ok(result.upgradedDamage.reason?.includes('arrow scaling mechanics'))
})

test('computeUpgradedDamage: no base damage returns unknown', () => {
  const result = computeUpgradedDamage(undefined, { kind: 'simulated', tier: 5 })
  assert.equal(result.baseDamage, undefined)
  assert.equal(result.upgradedDamage.kind, 'unknown')
  assert.equal(result.upgradedDamage.reason, 'No base damage in item data')
})

test('computeBowOnlyRatio: known values compute ratio', () => {
  const bowDamage: TaggedValue = { kind: 'estimate', value: 24, provenance: { kind: 'simulated', tier: 2 }, reason: 'Modeled from simulated tier +2; EQL arrow scaling undocumented' }
  const ratio = computeBowOnlyRatio(bowDamage, 26)
  assert.equal(ratio.kind, 'estimate')
  assert.equal(ratio.value, 24 / 26)
  assert.ok(ratio.reason?.includes('Bow damage is a modeled estimate'))
})

test('computeBowOnlyRatio: unknown bow damage propagates unknown', () => {
  const bowDamage: TaggedValue = { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'no tier' }
  const ratio = computeBowOnlyRatio(bowDamage, 26)
  assert.equal(ratio.kind, 'unknown')
  assert.equal(ratio.reason, 'no tier')
})

test('computeBowOnlyRatio: missing delay returns unknown', () => {
  const bowDamage: TaggedValue = { kind: 'estimate', value: 24, provenance: { kind: 'simulated', tier: 2 }, reason: 'Modeled from simulated tier +2; EQL arrow scaling undocumented' }
  const ratio = computeBowOnlyRatio(bowDamage, undefined)
  assert.equal(ratio.kind, 'unknown')
  assert.equal(ratio.reason, 'Bow delay not available')
})

test('computeCombinedRatio: known values compute combined ratio', () => {
  const bowDamage: TaggedValue = { kind: 'estimate', value: 24, provenance: { kind: 'simulated', tier: 2 }, reason: 'Modeled from simulated tier +2; EQL arrow scaling undocumented' }
  const arrowDamage: TaggedValue = { kind: 'estimate', value: 6, provenance: { kind: 'owned', tier: 3, place: 'inventory' }, reason: 'Modeled from owned tier +3; EQL arrow scaling undocumented' }
  const ratio = computeCombinedRatio(bowDamage, arrowDamage, 26)
  assert.equal(ratio.kind, 'estimate')
  assert.equal(ratio.value, 30 / 26)
  assert.ok(ratio.reason?.includes('Arrow damage is a modeled estimate'))
})

test('computeCombinedRatio: unknown arrow damage propagates unknown', () => {
  const bowDamage: TaggedValue = { kind: 'estimate', value: 24, provenance: { kind: 'simulated', tier: 2 }, reason: 'Modeled from simulated tier +2; EQL arrow scaling undocumented' }
  const arrowDamage: TaggedValue = { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'arrow unknown' }
  const ratio = computeCombinedRatio(bowDamage, arrowDamage, 26)
  assert.equal(ratio.kind, 'unknown')
  assert.equal(ratio.reason, 'arrow unknown')
})

test('computeCombinedRange: both ranges known returns plain base sum as derived (no tier scaling)', () => {
  const bowProv: TierProvenance = { kind: 'simulated', tier: 2 }
  const range = computeCombinedRange('150', '100', bowProv)
  // Arrow-range tier scaling is UNDOCUMENTED in EQL, so the combined range is never a `known`
  // tier-scaled figure. It is the plain sum of the two STATED base ranges, labelled `derived`.
  // 150 + 100 = 250 (NO +10*tier — that would be an invented verification).
  assert.equal(range.kind, 'derived')
  assert.equal(range.value, 250)
  assert.ok(range.reason?.includes('undocumented'), 'derived range must carry the honesty reason')
})

test('computeCombinedRange: missing range returns unknown', () => {
  const bowProv: TierProvenance = { kind: 'simulated', tier: 2 }
  const range = computeCombinedRange('150', undefined, bowProv)
  assert.equal(range.kind, 'unknown')
})

test('computeCombinedRange: unknown provenance still returns derived base sum (range is a stated fact, not a tier claim)', () => {
  const bowProv: TierProvenance = { kind: 'unknown' }
  const range = computeCombinedRange('150', '100', bowProv)
  // The combined range is the sum of two STATED base ranges — a fact about the items, independent of
  // tier provenance. It is `derived` (never `known`, never tier-scaled) even when provenance is
  // unknown, because the base ranges themselves are stated. Unknown PROVENANCE does not make the
  // stated base ranges unknown.
  assert.equal(range.kind, 'derived')
  assert.equal(range.value, 250)
})

test('computeCombinedRange: non-numeric range returns unknown', () => {
  const bowProv: TierProvenance = { kind: 'simulated', tier: 2 }
  const range = computeCombinedRange('50/75/100', '100', bowProv)
  assert.equal(range.kind, 'unknown')
})

test('computeArcheryPair: returns full result with explicit inputs', () => {
  const bowInput: ArcheryInput = { row: MOCK_BOW_ROW, provenance: { kind: 'simulated', tier: 2 } }
  const arrowInput: ArcheryInput = { row: MOCK_ARROW_ROW, provenance: { kind: 'owned', tier: 3, place: 'inventory' } }

  const result = computeArcheryPair({ bow: bowInput, arrow: arrowInput })

  assert.ok(result.bowResult)
  assert.ok(result.arrowResult)
  assert.ok(result.bowOnlyRatio)
  assert.ok(result.combinedRatio)
  assert.ok(result.combinedRange)
  assert.ok(result.inputs)
  assert.equal(result.inputs.bowDamage.kind, 'estimate')
  assert.equal(result.inputs.arrowDamage.kind, 'estimate')
  assert.equal(result.inputs.bowDelay, 26)
  assert.equal(result.inputs.bowRange, '150')
  assert.equal(result.inputs.arrowRange, '100')
})

test('computeUpgradedDamageForRow: works with GearRow-like object', () => {
  const row = { stats: { DMG: 20 } }
  const result = computeUpgradedDamageForRow(row, { kind: 'simulated', tier: 2 })
  assert.equal(result.baseDamage, 20)
  assert.equal(result.upgradedDamage.kind, 'estimate')
  assert.equal(result.upgradedDamage.value, 24)
  assert.ok(result.upgradedDamage.reason?.includes('Modeled from simulated tier'))
})

test('computeUpgradedDamageForRow: no DMG returns unknown', () => {
  const row = { stats: {} }
  const result = computeUpgradedDamageForRow(row, { kind: 'simulated', tier: 2 })
  assert.equal(result.baseDamage, undefined)
  assert.equal(result.upgradedDamage.kind, 'unknown')
})

test('provenance priority: manual > explicit > equipped > owned > simulated > unknown', () => {
  // Arrow with manual damage should use manual even if owned tier exists
  const arrow = { ...MOCK_ARROW_ROW, name: 'Test Arrow +1' }
  const prov = resolveArrowProvenance({ row: arrow, ownershipMap: MOCK_OWNERSHIP_MAP, simulatedTier: 5, manualDamage: 99 })
  assert.deepEqual(prov, { kind: 'manual', damage: 99 })
})

test('resolveArrowProvenance: shows manual arrow damage correctly', () => {
  const result = computeUpgradedDamage(5, { kind: 'manual', damage: 12 })
  assert.equal(result.upgradedDamage.value, 12)
  assert.equal(result.upgradedDamage.provenance.kind, 'manual')
})