// archeryElementalIndex.test.mts — QUALIFIED DAMAGE, CARRIED AS THE SOURCE STATED IT
//
// `Blessed Champion Arrows` is `DMG: 11 Fire DMG: 4`. Before this change the wiki's `Fire DMG` line
// reached the parser (`shared/itemStats.ts QUALIFIED_DAMAGE_KEYS`) and then fell out of the gear
// builder: `foldStatRows` refused every key `GEAR_STAT_KEYS` does not index into
// `unindexedStatKeys`, so the row carried `DMG: 11` and NOTHING about the fire. The owner asked for
// that to be retained as a separate type+amount, and this file is the proof that it is.
//
// WHAT IS DELIBERATELY *NOT* HERE:
//   * no summing into `DMG`. 11 + 4 is 15 only if you invent a rule the wiki never stated;
//   * no tier scaling. `gearScale.ts` does not touch this array — elemental damage is resistible and
//     a "+N scales it too" claim would be unsupported;
//   * no resist math and no invented zero. A page that states `Bane DMG: Undead +25` states a number
//     behind a target word, so `amount` is ABSENT and the verbatim text is kept.
//
// Half synthetic, half the real committed corpus (14 rows carry a qualified damage line).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex, readGearStats } from '../src/main/planner/gearIndex'
import {
  QUALIFIED_DAMAGE_STAT_KEYS,
  type GearRow,
  type GearStats
} from '../src/shared/planner/gear'
import { scaleGearRow } from '../src/shared/planner/gearScale'
import type { ItemStatBlock } from '../src/shared/itemStats'
import type { ItemUpgradeState } from '../src/shared/itemUpgrade'

// ---- synthetic blocks --------------------------------------------------------------------------

/**
 * Read a key the vector's TYPE says cannot exist. That is the assertion in three of the tests below:
 * a qualified damage line must never become an indexed stat, so the honest way to prove it is to ask
 * for the key through a widened view and demand nothing came back. A direct `stats.FIRE_DMG` would
 * not even compile, which is a weaker guarantee than a checked absence.
 */
function statAt(stats: GearStats, key: string): number | undefined {
  return (stats as Record<string, number | undefined>)[key]
}

function block(stats: ItemStatBlock['stats']): ItemStatBlock {
  return { flags: [], stats, saves: [], effects: [], exaltationSlots: [], extras: [] }
}

test('a qualified damage line is carried as a type+amount pair, and stays out of the vector', () => {
  const read = readGearStats(block([
    { key: 'DMG', value: '11' },
    { key: 'Fire DMg', value: '4' }
  ]))

  // The base damage is the base damage — the qualified line did not overwrite or add to it.
  assert.equal(read.stats.DMG, 11)
  assert.equal(statAt(read.stats, 'FIRE_DMG'), undefined, 'a qualified line must not become an indexed stat')

  // And it survived as its own fact.
  assert.deepEqual(read.qualifiedDamage, [{ key: 'FIRE_DMG', text: '4', amount: 4 }])
})

test('a qualified line whose value is not a plain number keeps its text and leaves amount ABSENT', () => {
  // `Bane DMG: Undead +25` — the number is real but so is the target word in front of it. Reading
  // 25 out of that would be a guess about a condition, so the amount is absent and the text is not.
  const read = readGearStats(block([
    { key: 'DMG', value: '5' },
    { key: 'Bane DMG', value: 'Undead +25' }
  ]))
  assert.equal(read.stats.DMG, 5)
  assert.deepEqual(read.qualifiedDamage, [{ key: 'BANE_DMG', text: 'Undead +25' }])
  assert.equal(read.qualifiedDamage![0].amount, undefined, 'amount must be ABSENT, never 0 and never 25')
  assert.ok(!('amount' in read.qualifiedDamage![0]), 'the key itself must be absent, not undefined-valued')
})

test('a qualified line whose value trails a word is refused a number too', () => {
  // `Bane DMG: Gnoll 5` (Gnoll Slayer) — the same rule as above, from the other side.
  const read = readGearStats(block([{ key: 'Bane DMG', value: 'Gnoll 5' }]))
  assert.deepEqual(read.qualifiedDamage, [{ key: 'BANE_DMG', text: 'Gnoll 5' }])
  assert.equal(read.qualifiedDamage![0].amount, undefined)
})

test('an item with no qualified line states NONE — the field is absent, not empty', () => {
  const read = readGearStats(block([{ key: 'DMG', value: '8' }]))
  assert.equal(read.qualifiedDamage, undefined, 'absent is the only spelling of "stated none"')
  assert.ok(!('qualifiedDamage' in read), 'and the key must not be present at all')
})

test('every qualified key the corpus can state is in the modeled vocabulary', () => {
  assert.deepEqual([...QUALIFIED_DAMAGE_STAT_KEYS], ['FIRE_DMG', 'COLD_DMG', 'POISON_DMG', 'MAGIC_DMG', 'BANE_DMG'])
  for (const key of QUALIFIED_DAMAGE_STAT_KEYS) {
    const read = readGearStats(block([{ key: key.replace('_DMG', ' DMG'), value: '7' }]))
    assert.deepEqual(read.qualifiedDamage, [{ key, text: '7', amount: 7 }], key)
  }
})

test('qualified damage is NOT one of the indexed comparison keys', () => {
  // The census equality in tests/gearIndex.test.mts pins these as unindexed; this is the reason.
  const read = readGearStats(block([{ key: 'Fire DMG', value: '4' }]))
  assert.deepEqual(Object.keys(read.stats), [], 'nothing at all entered the vector')
})

test('scaling never touches qualified damage — no tier math is applied to it', () => {
  const base: GearRow = {
    key: 'blessed champion arrows',
    name: 'Blessed Champion Arrows',
    searchKey: 'blessed champion arrows',
    slots: ['AMMO'],
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    skill: 'Archery',
    stats: { DMG: 11, DELAY: 0 },
    qualifiedDamage: [{ key: 'FIRE_DMG', text: '4', amount: 4 }],
    effects: []
  }
  const state: ItemUpgradeState = { full: 10, fraction: 0 }
  const scaled = scaleGearRow(base, state)

  // The row is a pure map: the base is untouched.
  assert.deepEqual(base.qualifiedDamage, [{ key: 'FIRE_DMG', text: '4', amount: 4 }])
  // And the qualified amount is the SAME at +10 as at +0. Nothing invented a scaling.
  assert.deepEqual(scaled.qualifiedDamage, base.qualifiedDamage, 'qualified damage must not scale')
  assert.equal(statAt(scaled.stats, 'FIRE_DMG'), undefined, 'and it must never appear in the scaled vector')
})

// ================================================================================================
// THE REAL COMMITTED CORPUS
// ================================================================================================

const file = itemsJson as unknown as ItemDbFile
const index = buildGearIndex(file)
const rows = index.rows
const byName = new Map(rows.map((r) => [r.name, r]))

function named(name: string): GearRow {
  const r = byName.get(name)
  assert.ok(r !== undefined, `the committed corpus has no row named ${name}`)
  return r
}

test('committed corpus: Blessed Champion Arrows keeps physical 11 and FIRE 4 as two facts', () => {
  const r = named('Blessed Champion Arrows')
  assert.equal(r.stats.DMG, 11, 'the physical damage')
  assert.deepEqual(r.qualifiedDamage, [{ key: 'FIRE_DMG', text: '4', amount: 4 }])
  assert.equal(statAt(r.stats, 'FIRE_DMG'), undefined, 'and it is not folded into the vector')
})

test('committed corpus: Blessed Guardian Arrows keeps physical 11 and COLD 4 as two facts', () => {
  const r = named('Blessed Guardian Arrows')
  assert.equal(r.stats.DMG, 11)
  assert.deepEqual(r.qualifiedDamage, [{ key: 'COLD_DMG', text: '4', amount: 4 }])
})

test('committed corpus: the other qualified arrows carry theirs too', () => {
  assert.deepEqual(named('Mithril Champion Arrows').qualifiedDamage, [{ key: 'FIRE_DMG', text: '3', amount: 3 }])
  assert.deepEqual(named('Steel Guardian Arrows').qualifiedDamage, [{ key: 'COLD_DMG', text: '3', amount: 3 }])
  // Fleeting Memory states the Archery skill and a cold line together.
  assert.deepEqual(named('Fleeting Memory').qualifiedDamage, [{ key: 'COLD_DMG', text: '1', amount: 1 }])
})

test('committed corpus: a bane line keeps its target word and refuses an amount', () => {
  // These are the cases that would have been "fixed" into a number by a lazier reader.
  assert.deepEqual(named("Handmaiden's Handwrap").qualifiedDamage, [{ key: 'BANE_DMG', text: 'Undead +25' }])
  assert.equal(named("Handmaiden's Handwrap").qualifiedDamage![0].amount, undefined)
  assert.deepEqual(named('Gnoll Slayer').qualifiedDamage, [{ key: 'BANE_DMG', text: 'Gnoll 5' }])
  assert.deepEqual(named('Greenmist').qualifiedDamage, [{ key: 'BANE_DMG', text: 'Shissar +6' }])
})

test('committed corpus: the build census counts every qualified line it carried', () => {
  // The census is the law-1 discipline: a rescrape that stops stating these turns the suite red
  // instead of silently dropping the column.
  const lines = index.stats.qualifiedDamageLines
  assert.ok(index.stats.qualifiedDamageRows >= 14, `only ${index.stats.qualifiedDamageRows} rows carry one`)

  // Counted from the ROWS, so the census and the payload cannot disagree.
  const fromRows = new Map<string, number>()
  for (const r of rows) for (const line of r.qualifiedDamage ?? []) fromRows.set(line.key, (fromRows.get(line.key) ?? 0) + 1)
  assert.deepEqual(Object.fromEntries([...fromRows].sort()), Object.fromEntries(Object.entries(lines).sort()))
})

test('committed corpus: an item with no qualified line has the field absent, never zero-filled', () => {
  for (const name of ['Shardwing Arrow', 'Throwing Knife', 'Wind Saber', 'Oakwynd']) {
    const r = named(name)
    assert.equal(r.qualifiedDamage, undefined, name)
    assert.ok(!('qualifiedDamage' in r), `${name} must not carry the key at all`)
  }
})

test('committed corpus: no qualified line ever became an indexed stat key', () => {
  // The whole reason this field exists apart from `stats`: folding `Fire DMG` into the vector is how
  // a weapon's base damage used to be invented.
  for (const r of rows) {
    for (const key of QUALIFIED_DAMAGE_STAT_KEYS) {
      assert.equal(statAt(r.stats, key), undefined, `${r.name} carries ${key} in the vector`)
    }
  }
})