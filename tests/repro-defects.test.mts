// Reproduction test for the archery compare defects reported in t_b14b8282
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveArrowProvenance, resolveBowProvenance } from '../src/shared/planner/archeryCompare/provenance.ts'
import type { GearRow } from '../src/shared/planner/gear.ts'
import type { GearOwnership } from '../src/shared/planner/archeryCompare/types.ts'

const mockArrow: GearRow = {
  key: 'synthetic',
  name: 'Synthetic Arrow +4',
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
  searchKey: 'synthetic arrow',
} as unknown as GearRow

const mockBow: GearRow = {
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

test('repro: Arrow +4 with ownershipMap=null and source=equipped returns unknown (no equipped identity)', () => {
  const prov = resolveArrowProvenance({ row: mockArrow, ownershipMap: null, simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'equipped' })
  console.log('Test 1 Result:', JSON.stringify(prov, null, 2))
  // Should be unknown since there's no equipped identity, not the name's +4
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('repro: Bow with ownership fact missing tier returns unknown (not tier 0)', () => {
  const ownershipMap = new Map<string, GearOwnership>([
    ['test-bow', {
      facts: [{ place: 'inventory', count: 1 }], // NO tier field
      exaltations: 0,
      owned: true,
      looted: true,
      lootedNotInDump: false,
    }]
  ])
  const prov = resolveBowProvenance({ row: mockBow, ownershipMap, equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  console.log('Test 2 Result:', JSON.stringify(prov, null, 2))
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('repro: Arrow with ownership fact missing tier returns unknown (not tier 0)', () => {
  const ownershipMap = new Map<string, GearOwnership>([
    ['synthetic', {
      facts: [{ place: 'inventory', count: 1 }], // NO tier field
      exaltations: 0,
      owned: true,
      looted: true,
      lootedNotInDump: false,
    }]
  ])
  const prov = resolveArrowProvenance({ row: mockArrow, ownershipMap, simulatedTier: undefined, manualDamage: undefined, userSelectedSource: 'owned' })
  console.log('Test 3 Result:', JSON.stringify(prov, null, 2))
  assert.deepEqual(prov, { kind: 'unknown' })
})

test('repro: Mixed known+unknown copies picks highest KNOWN tier', () => {
  const ownershipMap = new Map<string, GearOwnership>([
    ['test-bow', {
      facts: [
        { place: 'inventory', tier: 2, count: 1 },
        { place: 'bank', count: 1 }, // missing tier
      ],
      exaltations: 0,
      owned: true,
      looted: true,
      lootedNotInDump: false,
    }]
  ])
  const prov = resolveBowProvenance({ row: mockBow, ownershipMap, equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  console.log('Test 4 Result:', JSON.stringify(prov, null, 2))
  assert.deepEqual(prov, { kind: 'owned', tier: 2, place: 'inventory' })
})

test('repro: Explicit tier 0 is preserved', () => {
  const ownershipMap = new Map<string, GearOwnership>([
    ['test-bow', {
      facts: [{ place: 'inventory', tier: 0, count: 1 }],
      exaltations: 0,
      owned: true,
      looted: true,
      lootedNotInDump: false,
    }]
  ])
  const prov = resolveBowProvenance({ row: mockBow, ownershipMap, equippedBowKey: undefined, simulatedTier: undefined, preferEquipped: false })
  console.log('Test 5 Result:', JSON.stringify(prov, null, 2))
  assert.deepEqual(prov, { kind: 'owned', tier: 0, place: 'inventory' })
})
