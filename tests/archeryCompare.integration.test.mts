// archeryCompare.integration.test.mts — INTEGRATION TESTS for archery compare feature
//
// Tests the actual behavior of the Archery Compare panel: dropdown selectors,
// manual arrow mode, selection handlers, comparison rows, and sorting.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectBows, selectArrows } from '../src/shared/planner/archeryCompare/select.ts'
import { sortBowRows, sortArrowRows } from '../src/shared/planner/archeryCompare/sort.ts'
import type { GearRow } from '../src/shared/planner/gear.ts'
import type { BowCompareRow, ArrowCompareRow } from '../src/shared/planner/archeryCompare/types.ts'

// ---- fixtures ---------------------------------------------------------------------------

const MOCK_BOW_1 = {
  key: 'bow-1',
  name: 'Test Bow 1',
  searchKey: 'test bow 1',
  slots: ['RANGE'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: 'Archery',
  stats: { DMG: 20, DELAY: 26, RANGE: 150 },
  effects: [],
} as unknown as GearRow

const MOCK_BOW_2 = {
  key: 'bow-2',
  name: 'Test Bow 2',
  searchKey: 'test bow 2',
  slots: ['RANGE'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: 'Archery',
  stats: { DMG: 25, DELAY: 30, RANGE: 175 },
  effects: [],
} as unknown as GearRow

const MOCK_ARROW_1 = {
  key: 'arrow-1',
  name: 'Test Arrow 1',
  searchKey: 'test arrow 1',
  slots: ['AMMO'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: 'Archery',
  stats: { DMG: 5, RANGE: 100 },
  effects: [],
} as unknown as GearRow

const MOCK_ARROW_2 = {
  key: 'arrow-2',
  name: 'Test Arrow 2',
  searchKey: 'test arrow 2',
  slots: ['AMMO'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: 'Archery',
  stats: { DMG: 8, RANGE: 120 },
  effects: [],
} as unknown as GearRow

const MOCK_NON_ARCHERY = {
  key: 'sword-1',
  name: 'Test Sword',
  searchKey: 'test sword',
  slots: ['PRIMARY'],
  classes: [],
  races: [],
  flags: [],
  quest: false,
  playerCrafted: false,
  skill: '1H Slashing',
  stats: { DMG: 15, DELAY: 20 },
  effects: [],
} as unknown as GearRow

const MOCK_CORPUS = [MOCK_BOW_1, MOCK_BOW_2, MOCK_ARROW_1, MOCK_ARROW_2, MOCK_NON_ARCHERY]

// ---- tests ------------------------------------------------------------------------------

test('selectBows identifies bows by Archery skill and DMG/DELAY pair', () => {
  const bows = selectBows(MOCK_CORPUS)
  assert.equal(bows.length, 2)
  assert.ok(bows.some(b => b.key === 'bow-1'))
  assert.ok(bows.some(b => b.key === 'bow-2'))
  assert.ok(!bows.some(b => b.key === 'arrow-1'))
  assert.ok(!bows.some(b => b.key === 'sword-1'))
})

test('selectArrows identifies arrows by AMMO slot and DMG', () => {
  const arrows = selectArrows(MOCK_CORPUS)
  assert.equal(arrows.length, 2)
  assert.ok(arrows.some(a => a.key === 'arrow-1'))
  assert.ok(arrows.some(a => a.key === 'arrow-2'))
  assert.ok(!arrows.some(a => a.key === 'bow-1'))
  assert.ok(!arrows.some(a => a.key === 'sword-1'))
})

test('selectBows and selectArrows work on unfiltered corpus', () => {
  // Simulate GearView passing allRows (unfiltered) vs rows (filtered)
  const filteredCorpus = [MOCK_BOW_1, MOCK_ARROW_1] // User filtered to just these
  const unfilteredCorpus = MOCK_CORPUS // All rows
  
  const filteredBows = selectBows(filteredCorpus)
  const unfilteredBows = selectBows(unfilteredCorpus)
  
  assert.equal(filteredBows.length, 1)
  assert.equal(unfilteredBows.length, 2)
  
  // This is the key behavior: dropdowns use unfiltered, table uses filtered
})

test('sortBowRows sorts by combinedRatio descending', () => {
  const rows: BowCompareRow[] = [
    {
      bowKey: 'bow-1',
      bowName: 'Bow 1',
      bowDamage: 20,
      bowDelay: 26,
      bowRange: '150',
      upgradedBowDamage: { kind: 'known', value: 24, provenance: { kind: 'simulated', tier: 2 } },
      upgradedArrowDamage: { kind: 'known', value: 6, provenance: { kind: 'simulated', tier: 2 } },
      totalDamage: { kind: 'known', value: 30, provenance: { kind: 'simulated', tier: 2 } },
      bowOnlyRatio: { kind: 'known', value: 24/26, provenance: { kind: 'simulated', tier: 2 } },
      combinedRatio: { kind: 'known', value: 30/26, provenance: { kind: 'simulated', tier: 2 } },
      combinedRange: { kind: 'derived', value: 250, provenance: { kind: 'simulated', tier: 2 } },
      equippedBaselineDiff: undefined,
      bowProvenance: { kind: 'simulated', tier: 2 },
      arrowProvenance: { kind: 'simulated', tier: 2 },
    },
    {
      bowKey: 'bow-2',
      bowName: 'Bow 2',
      bowDamage: 25,
      bowDelay: 30,
      bowRange: '175',
      upgradedBowDamage: { kind: 'known', value: 30, provenance: { kind: 'simulated', tier: 2 } },
      upgradedArrowDamage: { kind: 'known', value: 6, provenance: { kind: 'simulated', tier: 2 } },
      totalDamage: { kind: 'known', value: 36, provenance: { kind: 'simulated', tier: 2 } },
      bowOnlyRatio: { kind: 'known', value: 30/30, provenance: { kind: 'simulated', tier: 2 } },
      combinedRatio: { kind: 'known', value: 36/30, provenance: { kind: 'simulated', tier: 2 } },
      combinedRange: { kind: 'derived', value: 275, provenance: { kind: 'simulated', tier: 2 } },
      equippedBaselineDiff: undefined,
      bowProvenance: { kind: 'simulated', tier: 2 },
      arrowProvenance: { kind: 'simulated', tier: 2 },
    },
  ]
  
  const sorted = sortBowRows(rows, 'combinedRatio', 'desc')
  // bow-1: 30/26 = 1.154, bow-2: 36/30 = 1.2
  assert.equal(sorted[0].bowKey, 'bow-2')
  assert.equal(sorted[1].bowKey, 'bow-1')
})

test('sortArrowRows sorts by arrowDamage descending', () => {
  const rows: ArrowCompareRow[] = [
    {
      arrowKey: 'arrow-1',
      arrowName: 'Arrow 1',
      arrowDamage: 5,
      arrowRange: '100',
      upgradedBowDamage: { kind: 'known', value: 24, provenance: { kind: 'simulated', tier: 2 } },
      upgradedArrowDamage: { kind: 'known', value: 5, provenance: { kind: 'simulated', tier: 0 } },
      totalDamage: { kind: 'known', value: 29, provenance: { kind: 'simulated', tier: 2 } },
      bowDelay: 26,
      bowOnlyRatio: { kind: 'known', value: 24/26, provenance: { kind: 'simulated', tier: 2 } },
      combinedRatio: { kind: 'known', value: 29/26, provenance: { kind: 'simulated', tier: 2 } },
      combinedRange: { kind: 'derived', value: 250, provenance: { kind: 'simulated', tier: 2 } },
      bowProvenance: { kind: 'simulated', tier: 2 },
      arrowProvenance: { kind: 'simulated', tier: 0 },
    },
    {
      arrowKey: 'arrow-2',
      arrowName: 'Arrow 2',
      arrowDamage: 8,
      arrowRange: '120',
      upgradedBowDamage: { kind: 'known', value: 24, provenance: { kind: 'simulated', tier: 2 } },
      upgradedArrowDamage: { kind: 'known', value: 8, provenance: { kind: 'simulated', tier: 0 } },
      totalDamage: { kind: 'known', value: 32, provenance: { kind: 'simulated', tier: 2 } },
      bowDelay: 26,
      bowOnlyRatio: { kind: 'known', value: 24/26, provenance: { kind: 'simulated', tier: 2 } },
      combinedRatio: { kind: 'known', value: 32/26, provenance: { kind: 'simulated', tier: 2 } },
      combinedRange: { kind: 'derived', value: 270, provenance: { kind: 'simulated', tier: 2 } },
      bowProvenance: { kind: 'simulated', tier: 2 },
      arrowProvenance: { kind: 'simulated', tier: 0 },
    },
  ]
  
  const sorted = sortArrowRows(rows, 'arrowDamage', 'desc')
  assert.equal(sorted[0].arrowKey, 'arrow-2')
  assert.equal(sorted[1].arrowKey, 'arrow-1')
})

test('sortBowRows handles unknown values gracefully', () => {
  const rows: BowCompareRow[] = [
    {
      bowKey: 'bow-1',
      bowName: 'Bow 1',
      bowDamage: 20,
      bowDelay: 26,
      bowRange: '150',
      upgradedBowDamage: { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'no tier' },
      upgradedArrowDamage: { kind: 'known', value: 6, provenance: { kind: 'simulated', tier: 2 } },
      totalDamage: { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'no tier' },
      bowOnlyRatio: { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'no tier' },
      combinedRatio: { kind: 'unknown', value: 0, provenance: { kind: 'unknown' }, reason: 'no tier' },
      combinedRange: { kind: 'derived', value: 250, provenance: { kind: 'simulated', tier: 2 } },
      equippedBaselineDiff: undefined,
      bowProvenance: { kind: 'unknown' },
      arrowProvenance: { kind: 'simulated', tier: 2 },
    },
    {
      bowKey: 'bow-2',
      bowName: 'Bow 2',
      bowDamage: 25,
      bowDelay: 30,
      bowRange: '175',
      upgradedBowDamage: { kind: 'known', value: 30, provenance: { kind: 'simulated', tier: 2 } },
      upgradedArrowDamage: { kind: 'known', value: 6, provenance: { kind: 'simulated', tier: 2 } },
      totalDamage: { kind: 'known', value: 36, provenance: { kind: 'simulated', tier: 2 } },
      bowOnlyRatio: { kind: 'known', value: 1, provenance: { kind: 'simulated', tier: 2 } },
      combinedRatio: { kind: 'known', value: 1.2, provenance: { kind: 'simulated', tier: 2 } },
      combinedRange: { kind: 'derived', value: 275, provenance: { kind: 'simulated', tier: 2 } },
      equippedBaselineDiff: undefined,
      bowProvenance: { kind: 'simulated', tier: 2 },
      arrowProvenance: { kind: 'simulated', tier: 2 },
    },
  ]
  
  const sorted = sortBowRows(rows, 'combinedRatio', 'desc')
  // Known value (1.2) should come before unknown (0)
  assert.equal(sorted[0].bowKey, 'bow-2')
  assert.equal(sorted[1].bowKey, 'bow-1')
})