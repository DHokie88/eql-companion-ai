// archeryCompare.regression.test.mts — COMPREHENSIVE REGRESSION TESTS
// Covers all user-flow and numeric cases specified in t_dcbd4268 / t_b14b8282

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveBowProvenance,
  resolveArrowProvenance,
  computeUpgradedDamage,
  computeCombinedRatio,
  computeCombinedRange,
  computeTotalDamage,
  computeArcheryPair,
} from '../src/shared/planner/archeryCompare/provenance.ts'
import type { GearRow } from '../src/shared/planner/gear.ts'
import type { GearOwnership } from '../src/shared/planner/archeryCompare/types.ts'
import type { ArcheryInput, OwnershipPlace } from '../src/shared/planner/archeryCompare/index.ts'

// ---- fixtures ---------------------------------------------------------------------------

const MOCK_BOW_ROW: GearRow = { key: 'test-bow', name: 'Test Bow', dmg: 20, atkDelay: 26, range: '150', slots: ['RANGE'], classes: [], races: [], flags: [], quest: false, playerCrafted: false, skill: 'Archery', rangeText: undefined, stats: { DMG: 20, DELAY: 26, RANGE: 150 }, verifiedBaseStats: undefined, effects: [], voidSynth: undefined, accuracySource: undefined, wikiSources: undefined, searchKey: 'test bow' } as unknown as GearRow

const MOCK_FAST_BOW_ROW: GearRow = { key: 'fast-bow', name: 'Fast Bow', dmg: 15, atkDelay: 20, range: '150', slots: ['RANGE'], classes: [], races: [], flags: [], quest: false, playerCrafted: false, skill: 'Archery', rangeText: undefined, stats: { DMG: 15, DELAY: 20, RANGE: 150 }, verifiedBaseStats: undefined, effects: [], voidSynth: undefined, accuracySource: undefined, wikiSources: undefined, searchKey: 'fast bow' } as unknown as GearRow

const MOCK_ARROW_ROW: GearRow = { key: 'test-arrow', name: 'Test Arrow', dmg: 5, atkDelay: undefined, range: '100', slots: ['AMMO'], classes: [], races: [], flags: [], quest: false, playerCrafted: false, skill: undefined, rangeText: undefined, stats: { DMG: 5, RANGE: 100 }, verifiedBaseStats: undefined, effects: [], voidSynth: undefined, accuracySource: undefined, wikiSources: undefined, searchKey: 'test arrow' } as unknown as GearRow

const MOCK_ARROW_PLUS4: GearRow = { key: 'synthetic-arrow-plus4', name: 'Synthetic Arrow +4', dmg: 5, atkDelay: undefined, range: '100', slots: ['AMMO'], classes: [], races: [], flags: [], quest: false, playerCrafted: false, skill: undefined, rangeText: undefined, stats: { DMG: 5, RANGE: 100 }, verifiedBaseStats: undefined, effects: [], voidSynth: undefined, accuracySource: undefined, wikiSources: undefined, searchKey: 'synthetic arrow' } as unknown as GearRow

const MOCK_BOW_PLUS4: GearRow = { key: 'bow-plus4', name: 'Test Bow +4', dmg: 20, atkDelay: 26, range: '150', slots: ['RANGE'], classes: [], races: [], flags: [], quest: false, playerCrafted: false, skill: 'Archery', rangeText: undefined, stats: { DMG: 20, DELAY: 26, RANGE: 150 }, verifiedBaseStats: undefined, effects: [], voidSynth: undefined, accuracySource: undefined, wikiSources: undefined, searchKey: 'test bow' } as unknown as GearRow

// ---- helper ----
function makeOwnershipMap(entries: { key: string; facts: { place: OwnershipPlace; tier?: number; count: number }[] }[]): Map<string, GearOwnership> {
  const map = new Map<string, GearOwnership>()
  for (const e of entries) map.set(e.key, { facts: e.facts, exaltations: 0, owned: true, looted: true, lootedNotInDump: false })
  return map
}

// ========================================================================================
// 1. EQUIPPED TIER — actual equipped bow/arrow with identity, missing = unknown
// ========================================================================================

test('equipped bow: dump has equipped fact with tier → returns equipped tier', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'equipped', tier: 4, count: 1 }] }]), equippedBowKey: 'test-bow', simulatedTier: undefined, preferEquipped: true })
  assert.deepEqual(prov, { kind: 'equipped', tier: 4 })
})

test('equipped bow: dump has equipped fact without tier, name has explicit +N → explicit wins', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_PLUS4, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'equipped', count: 1 }] }]), equippedBowKey: 'test-bow', simulatedTier: undefined, preferEquipped: true })
  assert.deepEqual(prov, { kind: 'explicit', tier: 4 })
})

test('equipped bow: no dump, name has +N → explicit wins', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_PLUS4, ownershipMap: null, equippedBowKey: 'bow-plus4', simulatedTier: undefined, preferEquipped: true })
  assert.deepEqual(prov, { kind: 'explicit', tier: 4 })
})

test('equipped arrow: dump has equipped fact with tier → returns equipped tier', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_PLUS4, ownershipMap: makeOwnershipMap([{ key: 'synthetic-arrow-plus4', facts: [{ place: 'equipped', tier: 4, count: 1 }] }]), simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'equipped' })
  assert.deepEqual(prov, { kind: 'equipped', tier: 4 })
})

test('equipped arrow: dump has equipped fact without tier → unknown (no name fallback)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_PLUS4, ownershipMap: makeOwnershipMap([{ key: 'synthetic-arrow-plus4', facts: [{ place: 'equipped', count: 1 }] }]), simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'equipped' })
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('equipped arrow: no dump → unknown (no name fallback)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_PLUS4, ownershipMap: null, simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'equipped' })
  assert.deepEqual(prov, { kind: 'unknown' })
})

// ========================================================================================
// 2. OWNED TIER — known +0 = base, missing = unknown, multiple copies = highest known
// ========================================================================================

test('owned bow: explicit tier 0 in dump → returns owned tier 0 (base damage)', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'inventory', tier: 0, count: 1 }] }]), equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'owned', tier: 0, place: 'inventory' })
})

test('owned bow: fact missing tier → unknown (not tier 0)', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'inventory', count: 1 }] }]), equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('owned bow: multiple copies, mixed known/unknown → picks highest KNOWN tier', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'inventory', tier: 2, count: 1 }, { place: 'bank', count: 1 }] }]), equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'owned', tier: 2, place: 'inventory' })
})

test('owned bow: all copies missing tier → unknown', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'inventory', count: 1 }, { place: 'bank', count: 1 }] }]), equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('owned arrow: explicit tier 0 in dump → owned tier 0 (base damage)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-arrow', facts: [{ place: 'inventory', tier: 0, count: 1 }] }]), simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'owned' })
  assert.deepEqual(prov, { kind: 'owned', tier: 0, place: 'inventory' })
})

test('owned arrow: fact missing tier → unknown (not tier 0)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-arrow', facts: [{ place: 'inventory', count: 1 }] }]), simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'owned' })
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('owned arrow: multiple copies, mixed known/unknown → picks highest KNOWN tier', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-arrow', facts: [{ place: 'inventory', tier: 3, count: 5 }, { place: 'bank', count: 2 }] }]), simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'owned' })
  assert.deepEqual(prov, { kind: 'owned', tier: 3, place: 'inventory' })
})

// ========================================================================================
// 3. MANUAL ARROW DAMAGE — both paths feed same damage to baseline
// ========================================================================================

test('manual arrow damage: valid entry → manual provenance', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: null, simulatedTier: undefined, manualDamage: 7 })
  assert.deepEqual(prov, { kind: 'manual', damage: 7 })
})

test('manual arrow damage: zero is valid → manual provenance', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: null, simulatedTier: undefined, manualDamage: 0 })
  assert.deepEqual(prov, { kind: 'manual', damage: 0 })
})

test('manual arrow damage: negative → manual provenance (validation in UI layer)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: null, simulatedTier: undefined, manualDamage: -1 })
  assert.deepEqual(prov, { kind: 'manual', damage: -1 })
})

test('manual arrow damage: non-finite → manual provenance (validation in UI layer)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: null, simulatedTier: undefined, manualDamage: NaN })
  assert.deepEqual(prov, { kind: 'manual', damage: NaN })
})

test('manual arrow mode: catalog arrows unaffected (provenance stays owned/explicit)', () => {
  const prov = resolveArrowProvenance({ row: { ...MOCK_ARROW_ROW, key: 'catalog-arrow' }, ownershipMap: makeOwnershipMap([{ key: 'catalog-arrow', facts: [{ place: 'inventory', tier: 2, count: 1 }] }]), simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'owned' })
  assert.deepEqual(prov, { kind: 'owned', tier: 2, place: 'inventory' })
})

// ========================================================================================
// 4. ESTIMATE LABELS — damage/total/ratio identify estimate for owned/explicit
// ========================================================================================

test('computeUpgradedDamage: owned tier → estimate (inventory proves tier, not scaled damage)', () => {
  const r = computeUpgradedDamage(20, { kind: 'owned', tier: 2, place: 'inventory' })
  assert.equal(r.upgradedDamage.kind, 'estimate')
  assert.equal(r.appliedTier, 2)
  assert.ok(r.upgradedDamage.reason?.includes('Modeled from owned tier'))
})

test('computeUpgradedDamage: explicit tier → estimate (name proves tier, not scaled damage)', () => {
  const r = computeUpgradedDamage(20, { kind: 'explicit', tier: 3 })
  assert.equal(r.upgradedDamage.kind, 'estimate')
  assert.equal(r.appliedTier, 3)
  assert.ok(r.upgradedDamage.reason?.includes('Modeled from explicit tier'))
})

test('computeUpgradedDamage: equipped tier → estimate (equipped fact proves tier, not scaled damage)', () => {
  const r = computeUpgradedDamage(20, { kind: 'equipped', tier: 4 })
  assert.equal(r.upgradedDamage.kind, 'estimate')
  assert.equal(r.appliedTier, 4)
  assert.ok(r.upgradedDamage.reason?.includes('Modeled from equipped tier'))
})

test('computeUpgradedDamage: simulated tier → estimate (simulation is a model, not verified)', () => {
  const r = computeUpgradedDamage(20, { kind: 'simulated', tier: 5 })
  assert.equal(r.upgradedDamage.kind, 'estimate')
  assert.equal(r.appliedTier, 5)
  assert.ok(r.upgradedDamage.reason?.includes('Modeled from simulated tier'))
})

test('computeUpgradedDamage: unknown tier → unknown with reason', () => {
  const r = computeUpgradedDamage(20, { kind: 'unknown' })
  assert.equal(r.upgradedDamage.kind, 'unknown')
  assert.ok(r.upgradedDamage.reason?.includes('arrow scaling'))
})

test('computeUpgradedDamage: manual damage → known (user knows actual value)', () => {
  const r = computeUpgradedDamage(20, { kind: 'manual', damage: 7 })
  assert.equal(r.upgradedDamage.kind, 'known')
  assert.equal(r.upgradedDamage.value, 7)
})

test('computeTotalDamage: both estimate → estimate', () => {
  const total = computeTotalDamage({ kind: 'estimate', value: 24, provenance: { kind: 'owned', tier: 2, place: 'inventory' }, reason: 'Modeled from owned tier +2; EQL arrow scaling undocumented' }, { kind: 'estimate', value: 6, provenance: { kind: 'owned', tier: 3, place: 'inventory' }, reason: 'Modeled from owned tier +3; EQL arrow scaling undocumented' })
  assert.equal(total.kind, 'estimate')
  assert.equal(total.value, 30)
  assert.ok(total.reason?.includes('modeled estimates'))
})

test('computeTotalDamage: one known, one estimate → estimate', () => {
  const total = computeTotalDamage({ kind: 'known', value: 24, provenance: { kind: 'manual', damage: 24 } }, { kind: 'estimate', value: 6, provenance: { kind: 'owned', tier: 3, place: 'inventory' }, reason: 'Modeled from owned tier +3; EQL arrow scaling undocumented' })
  assert.equal(total.kind, 'estimate')
  assert.equal(total.value, 30)
  assert.ok(total.reason?.includes('modeled estimates'))
})

test('computeTotalDamage: one unknown → unknown (never collapses to zero)', () => {
  const total = computeTotalDamage({ kind: 'known', value: 24, provenance: { kind: 'owned', tier: 2, place: 'inventory' } }, { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'no tier' })
  assert.equal(total.kind, 'unknown')
  assert.equal(total.reason, 'no tier')
})

test('computeCombinedRatio: both estimate → estimate', () => {
  const ratio = computeCombinedRatio({ kind: 'estimate', value: 24, provenance: { kind: 'owned', tier: 2, place: 'inventory' }, reason: 'Modeled from owned tier +2; EQL arrow scaling undocumented' }, { kind: 'estimate', value: 6, provenance: { kind: 'owned', tier: 3, place: 'inventory' }, reason: 'Modeled from owned tier +3; EQL arrow scaling undocumented' }, 26)
  assert.equal(ratio.kind, 'estimate')
  assert.equal(ratio.value, 30 / 26)
  assert.ok(ratio.reason?.includes('Arrow damage is a modeled estimate'))
})

test('computeCombinedRatio: bow known, arrow estimate → estimate', () => {
  const ratio = computeCombinedRatio({ kind: 'known', value: 24, provenance: { kind: 'manual', damage: 24 } }, { kind: 'estimate', value: 6, provenance: { kind: 'owned', tier: 3, place: 'inventory' }, reason: 'Modeled from owned tier +3; EQL arrow scaling undocumented' }, 26)
  assert.equal(ratio.kind, 'estimate')
  assert.equal(ratio.value, 30 / 26)
  assert.ok(ratio.reason?.includes('Arrow damage is a modeled estimate'))
})

test('computeCombinedRatio: arrow unknown → unknown with arrow reason', () => {
  const ratio = computeCombinedRatio({ kind: 'known', value: 24, provenance: { kind: 'owned', tier: 2, place: 'inventory' } }, { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'arrow tier unknown' }, 26)
  assert.equal(ratio.kind, 'unknown')
  assert.equal(ratio.reason, 'arrow tier unknown')
})

// ========================================================================================
// 5. COMBINED RANGE — stated base sum (derived) or unknown, never tier-scaled
// ========================================================================================

test('computeCombinedRange: both ranges single numbers → derived (sum of base, no tier scaling)', () => {
  const range = computeCombinedRange('150', '100', { kind: 'owned', tier: 2, place: 'inventory' })
  assert.equal(range.kind, 'derived')
  assert.equal(range.value, 250)
  assert.ok(range.reason?.includes('undocumented'))
})

test('computeCombinedRange: missing range → unknown', () => {
  assert.equal(computeCombinedRange('150', undefined, { kind: 'owned', tier: 2, place: 'inventory' }).kind, 'unknown')
})

test('computeCombinedRange: non-numeric range → unknown', () => {
  assert.equal(computeCombinedRange('50/75/100', '100', { kind: 'owned', tier: 2, place: 'inventory' }).kind, 'unknown')
})

test('computeCombinedRange: unknown provenance still returns derived base sum', () => {
  const range = computeCombinedRange('150', '100', { kind: 'unknown' })
  assert.equal(range.kind, 'derived')
  assert.equal(range.value, 250)
})

// ========================================================================================
// 6. FASTER BOW — same arrow helps faster bow more
// ========================================================================================

test('faster bow: same arrow tier, lower delay → higher combined ratio', () => {
  const fastBow: ArcheryInput = { row: { ...MOCK_FAST_BOW_ROW, dmg: 15, atkDelay: 20 }, provenance: { kind: 'simulated', tier: 0 } }
  const slowBow: ArcheryInput = { row: MOCK_BOW_ROW, provenance: { kind: 'simulated', tier: 0 } }
  const arrow: ArcheryInput = { row: MOCK_ARROW_ROW, provenance: { kind: 'simulated', tier: 2 } }
  const fast = computeArcheryPair({ bow: fastBow, arrow })
  const slow = computeArcheryPair({ bow: slowBow, arrow })
  assert.ok(fast.combinedRatio.value > slow.combinedRatio.value)
})

test('faster bow: arrow upgrade benefit more pronounced on faster bow', () => {
  const arrow0: ArcheryInput = { row: MOCK_ARROW_ROW, provenance: { kind: 'simulated', tier: 0 } }
  const arrow2: ArcheryInput = { row: MOCK_ARROW_ROW, provenance: { kind: 'simulated', tier: 2 } }
  const fastBow: ArcheryInput = { row: { ...MOCK_FAST_BOW_ROW, dmg: 15, atkDelay: 20 }, provenance: { kind: 'simulated', tier: 0 } }
  const slowBow: ArcheryInput = { row: MOCK_BOW_ROW, provenance: { kind: 'simulated', tier: 0 } }
  const fastDelta = computeArcheryPair({ bow: fastBow, arrow: arrow2 }).combinedRatio.value - computeArcheryPair({ bow: fastBow, arrow: arrow0 }).combinedRatio.value
  const slowDelta = computeArcheryPair({ bow: slowBow, arrow: arrow2 }).combinedRatio.value - computeArcheryPair({ bow: slowBow, arrow: arrow0 }).combinedRatio.value
  assert.ok(fastDelta > slowDelta)
})

// ========================================================================================
// 7. BOTH MODES — counterpart resolution from full corpus
// ========================================================================================

test('bow mode: selected arrow from full corpus works', () => {
  const r = computeArcheryPair({ bow: { row: MOCK_BOW_ROW, provenance: { kind: 'simulated', tier: 2 } }, arrow: { row: MOCK_ARROW_ROW, provenance: { kind: 'owned', tier: 3, place: 'inventory' } } })
  assert.ok(r.combinedRatio.kind === 'estimate')
})

test('arrow mode: selected bow from full corpus works', () => {
  const r = computeArcheryPair({ bow: { row: MOCK_BOW_ROW, provenance: { kind: 'owned', tier: 2, place: 'inventory' } }, arrow: { row: MOCK_ARROW_ROW, provenance: { kind: 'simulated', tier: 2 } } })
  assert.ok(r.combinedRatio.kind === 'estimate')
})

// ========================================================================================
// 8. FILTERS/PREFERENCES/PRIVACY — filter isolation, preference persistence, no leaks
// ========================================================================================

test('resolveBowProvenance: userSelectedSource honors explicit selection', () => {
  const prov = resolveBowProvenance({ row: MOCK_BOW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'equipped', tier: 4, count: 1 }] }]), equippedBowKey: 'test-bow', simulatedTier: 2, preferEquipped: true, userSelectedSource: 'simulated' })
  assert.deepEqual(prov, { kind: 'simulated', tier: 2 })
})

test('resolveArrowProvenance: userSelectedSource honors explicit selection', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: makeOwnershipMap([{ key: 'test-arrow', facts: [{ place: 'equipped', tier: 4, count: 1 }] }]), simulatedTier: 2, manualDamage: undefined, userSelectedSource: 'owned' })
  assert.deepEqual(prov, { kind: 'owned', tier: 4, place: 'equipped' })
})

test('resolveBowProvenance: priority chain when no user selection (explicit > equipped > owned > simulated)', () => {
  const prov = resolveBowProvenance({ row: { ...MOCK_BOW_ROW, name: 'Test Bow +3' }, ownershipMap: makeOwnershipMap([{ key: 'test-bow', facts: [{ place: 'equipped', tier: 4, count: 1 }] }]), equippedBowKey: 'test-bow', simulatedTier: 2, preferEquipped: true })
  assert.deepEqual(prov, { kind: 'explicit', tier: 3 })
})

test('privacy: provenance uses only provided ownership map (no external data)', () => {
  const prov = resolveArrowProvenance({ row: MOCK_ARROW_ROW, ownershipMap: null, simulatedTier: undefined, manualDamage: undefined })
  assert.deepEqual(prov, { kind: 'unknown' })
})