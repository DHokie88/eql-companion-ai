// archeryRangedClassification.test.mts — WHAT A RANGED ITEM IS, PROVEN TWO WAYS
//
// Half synthetic (hand-built rows, so every witness is named and the rule is read off the fixture),
// half the REAL committed corpus (so a rescrape that moves a `Skill:` line or re-types an item turns
// this red instead of quietly putting a knife back in the arrow dropdown).
//
// THE TWO DEFECTS THIS FILE EXISTS TO KEEP FIXED, both reported by the owner against the shipped
// build and both reproduced here as behaviour rather than as a test title:
//
//   1. `selectArrows` accepted ANY `AMMO` + `DMG`, so Halfling Knife — `Slot: RANGE AMMO`,
//      `Skill: Throwingv2`, `DMG: 12`, `Atk Delay: 42` — was offered as an arrow and would have had
//      its damage added to a bow's ratio. 31 thrown weapons were in that list.
//   2. `isArcheryBow` never looked at the slot, so Blessed Champion Arrows — `Slot: AMMO`,
//      `Skill: Archery`, `Atk Delay: 0`, `DMG: 11` — answered `true` to the BOW test *and* to the
//      arrow test at the same time. An arrow is never a bow.
//
// AND THE THING A NAIVE FIX WOULD HAVE BROKEN: the 47 skill-less genuine arrows. Shardwing Arrow,
// Blessed Guardian Arrows, Steel Guardian Arrows and the twelve `Arrow of …` pages state no `Skill:`
// line at all. Rejecting "no skill" wholesale would have thrown all of them out, so they are kept on
// the game's own `itemtype` (27) — with contradictory or missing evidence answered `unknown` rather
// than guessed.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import itemModelsJson from '../src/main/data/itemModels.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import type { GearRow } from '../src/shared/planner/gear'
import {
  ITEM_TYPE_ARROW,
  ITEM_TYPE_BOW,
  itemTypeIndexFrom,
  itemTypeNameKey,
  type ItemTypeIndex
} from '../src/shared/planner/archeryCompare/ranged'
import {
  classifyRangedItem,
  isArcheryArrow,
  isArcheryBow,
  isThrowingWeapon,
  selectArrows,
  selectBows,
  selectThrowing
} from '../src/shared/planner/archeryCompare/select'
import * as archerySelectors from '../src/shared/planner/archeryCompare/select'

// ---- synthetic fixtures ------------------------------------------------------------------------

function row(name: string, over: Partial<GearRow>): GearRow {
  return {
    key: name.toLowerCase(),
    name,
    searchKey: name.toLowerCase(),
    slots: [],
    classes: [],
    races: [],
    flags: [],
    quest: false,
    playerCrafted: false,
    effects: [],
    stats: {},
    ...over
  }
}

/** `Slot: RANGE`, `Skill: Archery`, a damage and a positive delay — the shape of a bow. */
const BOW = row('Oakwynd', { slots: ['RANGE'], skill: 'Archery', stats: { DMG: 13, DELAY: 22, RANGE: 150 } })
/** `Slot: AMMO`, `Skill: Archery`, `Atk Delay: 0` — Blessed Champion Arrows' exact shape. */
const ARROW_WITH_ARCHERY_AND_ZERO_DELAY = row(
  'Blessed Champion Arrows',
  { slots: ['AMMO'], skill: 'Archery', stats: { DMG: 11, DELAY: 0, RANGE: 170 } }
)
/** `Slot: RANGE AMMO`, `Skill: Throwingv2` — Halfling Knife's exact shape. */
const THROWING_KNIFE = row(
  'Halfling Knife',
  { slots: ['RANGE', 'AMMO'], skill: 'Throwingv2', stats: { DMG: 12, DELAY: 42, RANGE: 60 } }
)
/** `Slot: AMMO`, `DMG`, no skill — Shardwing Arrow's exact shape. Needs the item type to be found. */
const SKILLLESS_ARROW = row('Shardwing Arrow', { slots: ['AMMO'], stats: { DMG: 12, RANGE: 100 } })
/** A melee weapon that happens to wear AMMO. The slot must never make it a projectile. */
const CLUB_IN_AMMO = row('Brokenskull Club', { slots: ['RANGE', 'PRIMARY', 'AMMO'], skill: '2H Blunt', stats: { DMG: 33, DELAY: 41 } })

/** A two-record table: `arrow` is itemtype 27, `ambiguous` carries two DISAGREED types. */
function fixtureItemTypeIndex(): ItemTypeIndex {
  const made = itemTypeIndexFrom({
    a: { name: 'Shardwing Arrow', itemtype: ITEM_TYPE_ARROW },
    b: { name: 'Oakwynd', itemtype: ITEM_TYPE_BOW },
    c: { name: 'Ambiguous Thing', itemtype: 7 },
    d: { name: 'Ambiguous Thing', itemtype: 10 }
  })
  assert.ok(made !== null, 'a well-formed table must build')
  return made
}

const FIXTURE_ITEMS = fixtureItemTypeIndex()

// ================================================================================================
// THE OWNER'S TWO REPRODUCTIONS, ON REAL-SHAPED ROWS
// ================================================================================================

test('an AMMO arrow with Archery skill and delay 0 is NEVER a bow', () => {
  // The reported defect: both selectors answered true for this one row.
  assert.equal(isArcheryBow(ARROW_WITH_ARCHERY_AND_ZERO_DELAY), false, 'AMMO arrow must not be a bow')
  assert.equal(isArcheryArrow(ARROW_WITH_ARCHERY_AND_ZERO_DELAY), true, 'it must still be an arrow')
  assert.deepEqual(classifyRangedItem(ARROW_WITH_ARCHERY_AND_ZERO_DELAY), { kind: 'arrow', evidence: 'skill' })
})

test('a zero attack delay does not make an arrow lose its arrowhood', () => {
  // `Atk Delay: 0` is the page STATING a zero. The bow test rejects it; the arrow test keeps it.
  assert.equal(ARROW_WITH_ARCHERY_AND_ZERO_DELAY.stats.DELAY, 0)
  assert.equal(selectArrows([ARROW_WITH_ARCHERY_AND_ZERO_DELAY]).length, 1)
  assert.equal(selectBows([ARROW_WITH_ARCHERY_AND_ZERO_DELAY]).length, 0)
})

test('Halfling Knife is a throwing weapon and is not an arrow', () => {
  assert.equal(isArcheryArrow(THROWING_KNIFE), false)
  assert.equal(isThrowingWeapon(THROWING_KNIFE), true)
  assert.deepEqual(classifyRangedItem(THROWING_KNIFE), { kind: 'throwing', evidence: 'skill' })
  assert.equal(selectArrows([THROWING_KNIFE]).length, 0, 'a thrown weapon is never in the arrow list')
  assert.equal(selectThrowing([THROWING_KNIFE]).length, 1)
})

test('a bow needs RANGE, the Archery skill and a POSITIVE finite delay', () => {
  assert.equal(isArcheryBow(BOW), true)

  // No RANGE: an Archery item that is not worn in the ranged slot is not a bow.
  const noRange = row('No Range', { slots: ['PRIMARY'], skill: 'Archery', stats: { DMG: 10, DELAY: 20 } })
  assert.equal(isArcheryBow(noRange), false)

  // Zero delay with RANGE: the masquerade shape, rejected on the delay as well as the slot.
  const zeroDelayRanged = row('Zero Delay Ranged', { slots: ['RANGE'], skill: 'Archery', stats: { DMG: 10, DELAY: 0 } })
  assert.equal(isArcheryBow(zeroDelayRanged), false)

  // No delay stated at all.
  const noDelay = row('No Delay', { slots: ['RANGE'], skill: 'Archery', stats: { DMG: 10 } })
  assert.equal(isArcheryBow(noDelay), false)

  // No damage.
  const noDmg = row('No Damage', { slots: ['RANGE'], skill: 'Archery', stats: { DELAY: 20 } })
  assert.equal(isArcheryBow(noDmg), false)

  // A melee skill in RANGE is not an archery bow.
  const melee = row('Melee In Range', { slots: ['RANGE'], skill: '1H Slashing', stats: { DMG: 10, DELAY: 20 } })
  assert.equal(isArcheryBow(melee), false)
})

test('RANGE + PRIMARY with Archery is a bow — the weapon is what is being used', () => {
  // Coldain Crossbow and Breezeboot's Frigid Gnasher are this shape in the committed corpus.
  const crossbow = row('Coldain Crossbow', { slots: ['RANGE', 'PRIMARY'], skill: 'Archery', stats: { DMG: 30, DELAY: 15 } })
  assert.equal(isArcheryBow(crossbow), true)
})

test('a melee weapon wearing AMMO is never turned into a projectile by the slot', () => {
  assert.equal(isArcheryArrow(CLUB_IN_AMMO), false)
  assert.equal(isArcheryBow(CLUB_IN_AMMO), false)
  assert.deepEqual(classifyRangedItem(CLUB_IN_AMMO), { kind: 'unknown', evidence: 'skill' })
  assert.equal(selectArrows([CLUB_IN_AMMO]).length, 0)
})

// ================================================================================================
// THE SKILL-LESS ARROWS: KEPT ON CORROBORATION, NOT ON THE SLOT
// ================================================================================================

test('a skill-less arrow is found on the game item type, not on its slot', () => {
  // WITHOUT the table: unknown. The slot alone is not evidence of anything.
  assert.deepEqual(classifyRangedItem(SKILLLESS_ARROW), { kind: 'unknown', evidence: 'none' })
  assert.equal(selectArrows([SKILLLESS_ARROW]).length, 0)

  // WITH it: an arrow, and the verdict says which witness produced it.
  assert.deepEqual(classifyRangedItem(SKILLLESS_ARROW, FIXTURE_ITEMS), { kind: 'arrow', evidence: 'itemType' })
  assert.equal(isArcheryArrow(SKILLLESS_ARROW, FIXTURE_ITEMS), true)
  assert.equal(selectArrows([SKILLLESS_ARROW], { items: FIXTURE_ITEMS }).length, 1)
})

test('an item type that disagrees between ids corroborates NOTHING', () => {
  // `Halfling Knife` is genuinely both 7 and 10 in the committed table; the join must not pick.
  const ambiguous = row('Ambiguous Thing', { slots: ['AMMO'], stats: { DMG: 5 } })
  assert.deepEqual(classifyRangedItem(ambiguous, FIXTURE_ITEMS), { kind: 'unknown', evidence: 'none' })
  assert.equal(selectArrows([ambiguous], { items: FIXTURE_ITEMS }).length, 0)
  assert.equal(selectThrowing([ambiguous], { items: FIXTURE_ITEMS }).length, 0)
})

test('a table that is not a table answers no corroboration instead of throwing', () => {
  assert.equal(itemTypeIndexFrom(undefined), null)
  assert.equal(itemTypeIndexFrom(null as unknown as undefined), null)
  const empty = itemTypeIndexFrom({})
  assert.ok(empty !== null)
  assert.deepEqual(empty.get('anything'), undefined)
})

test('the name fold takes the ` +N` tier suffix off, the way itemKey does', () => {
  // A GearRow.name is already through itemKey, so a bare toLowerCase join would miss every tiered row.
  const tiered = itemTypeIndexFrom({ x: { name: 'Shardwing Arrow +3', itemtype: ITEM_TYPE_ARROW } })
  assert.ok(tiered !== null)
  // Keys in the index are already folded (lowercase, no +N suffix). Lookup uses the same fold.
  assert.deepEqual(tiered.get('shardwing arrow'), [ITEM_TYPE_ARROW])
  assert.deepEqual(tiered.get(itemTypeNameKey('Shardwing Arrow +3')), [ITEM_TYPE_ARROW])
})

test('throwing classification is exposed separately and carries no comparable score', () => {
  // The three lists are disjoint by construction: nothing is in two of them.
  const corpus = [BOW, ARROW_WITH_ARCHERY_AND_ZERO_DELAY, THROWING_KNIFE, SKILLLESS_ARROW, CLUB_IN_AMMO]
  const bows = selectBows(corpus, { items: FIXTURE_ITEMS })
  const arrows = selectArrows(corpus, { items: FIXTURE_ITEMS })
  const thrown = selectThrowing(corpus, { items: FIXTURE_ITEMS })
  assert.deepEqual(bows.map((r) => r.name), ['Oakwynd'])
  assert.deepEqual(arrows.map((r) => r.name).sort(), ['Blessed Champion Arrows', 'Shardwing Arrow'])
  assert.deepEqual(thrown.map((r) => r.name), ['Halfling Knife'])

  const keys = new Set([...bows, ...arrows, ...thrown].map((r) => r.key))
  assert.equal(keys.size, bows.length + arrows.length + thrown.length, 'the three lists must be disjoint')

  // No score is offered for a thrower: the module exports no ranking for it at all. The assertion
  // is over the ACTUAL module surface, so adding a throwing score later fails this test.
  const surface = Object.keys(archerySelectors)
  assert.equal(
    surface.filter((k) => /throw.*score|score.*throw/i.test(k)).length,
    0,
    'a throwing score must not exist — a thrower has no bow in front of it to be compared against'
  )
})

// ================================================================================================
// THE REAL COMMITTED CORPUS
// ================================================================================================

const file = itemsJson as unknown as ItemDbFile
const rows = buildGearIndex(file).rows
const byName = new Map(rows.map((r) => [r.name, r]))
const corpusItems = itemTypeIndexFrom(
  (itemModelsJson as unknown as { byId: Record<string, { name: string; itemtype: number }> }).byId
)

function named(name: string): GearRow {
  const r = byName.get(name)
  assert.ok(r !== undefined, `the committed corpus has no row named ${name}`)
  return r
}

test('committed corpus: the Halfling Knife is thrown and out of the arrow list', () => {
  const knife = named('Halfling Knife')
  assert.deepEqual(knife.slots, ['RANGE', 'AMMO'], 'the page really does wear AMMO — which is why the slot was never enough')
  assert.equal(knife.skill, 'Throwingv2')
  assert.equal(knife.stats.DMG, 12)
  assert.equal(knife.stats.DELAY, 42)

  assert.equal(isArcheryArrow(knife, corpusItems), false)
  assert.equal(isThrowingWeapon(knife, corpusItems), true)
  assert.equal(selectArrows(rows, { items: corpusItems }).some((r) => r.key === knife.key), false)
})

test('committed corpus: Blessed Champion Arrows is an arrow and never a bow', () => {
  const arrows = named('Blessed Champion Arrows')
  assert.deepEqual(arrows.slots, ['AMMO'])
  assert.equal(arrows.skill, 'Archery')
  assert.equal(arrows.stats.DMG, 11)
  assert.equal(arrows.stats.DELAY, 0, 'the page states a zero delay; that is an arrow, not a bow')

  assert.equal(isArcheryArrow(arrows, corpusItems), true)
  assert.equal(isArcheryBow(arrows, corpusItems), false)
})

test('committed corpus: no thrown weapon is in the arrow list, and no item is in two lists', () => {
  const bows = selectBows(rows, { items: corpusItems })
  const arrows = selectArrows(rows, { items: corpusItems })
  const thrown = selectThrowing(rows, { items: corpusItems })

  // Floors from the measured build; a rescrape that grows the corpus stays green.
  assert.ok(bows.length >= 55, `only ${bows.length} bows`)
  assert.ok(arrows.length >= 55, `only ${arrows.length} arrows`)
  assert.ok(thrown.length >= 35, `only ${thrown.length} thrown weapons`)

  // THE LOAD-BEARING ASSERTION. Not one thrown weapon in the arrow list.
  const leaked = arrows.filter((r) => isThrowingWeapon(r, corpusItems))
  assert.deepEqual(leaked.map((r) => r.name), [], 'a thrown weapon reached the arrow list')

  // And nothing is classified as both.
  const arrowKeys = new Set(arrows.map((r) => r.key))
  const both = bows.filter((b) => arrowKeys.has(b.key))
  assert.deepEqual(both.map((r) => r.name), [], 'an item is both a bow and an arrow')
})

test('committed corpus: the named throwing weapons are all classified as thrown', () => {
  // Every one of these was in the OLD arrow list.
  const throwers = [
    'Halfling Knife', 'Throwing Knife', 'Throwing Axe', 'Throwing Boulder', 'Throwing Spear',
    'Shuriken', 'Skipping Stone', 'Velium Spear of Impaling', 'Velium Throwing Knife',
    'Forged Throwing Knife', 'Antonian Javelin', 'Sifaye Dart', 'Shissar Fangs', 'Turmoil Warts'
  ]
  for (const name of throwers) {
    const r = named(name)
    assert.equal(isThrowingWeapon(r, corpusItems), true, `${name} should be thrown`)
    assert.equal(isArcheryArrow(r, corpusItems), false, `${name} must not be an arrow`)
    assert.equal(isArcheryBow(r, corpusItems), false, `${name} must not be a bow`)
  }
})

test('committed corpus: the skill-less genuine arrows survive on corroboration', () => {
  // Without the table these are all `unknown` — the slot is not evidence.
  for (const name of ['Shardwing Arrow', 'Blessed Guardian Arrows', 'Steel Guardian Arrows', 'Arrow of Fire', 'Velium Bolt']) {
    const r = named(name)
    assert.equal(r.skill, undefined, `${name} states no skill line — that is the whole point`)
    assert.deepEqual(classifyRangedItem(r), { kind: 'unknown', evidence: 'none' })
    assert.equal(isArcheryArrow(r), false)

    // With it, they are arrows on the game's own item type, and discoverable in the list.
    assert.deepEqual(classifyRangedItem(r, corpusItems), { kind: 'arrow', evidence: 'itemType' }, name)
    assert.equal(isArcheryArrow(r, corpusItems), true, name)
  }

  const arrows = selectArrows(rows, { items: corpusItems })
  for (const name of ['Shardwing Arrow', 'Blessed Guardian Arrows', 'Steel Guardian Arrows', 'Arrow of Fire', 'Velium Bolt']) {
    assert.equal(arrows.some((r) => r.name === name), true, `${name} is missing from the arrow list`)
  }
})

test('committed corpus: a Wind Saber is a bow, and the bow set is all real bows', () => {
  const saber = named('Wind Saber')
  assert.equal(saber.skill, 'Archery')
  assert.deepEqual(saber.slots, ['RANGE'])
  assert.equal(isArcheryBow(saber, corpusItems), true)
  assert.equal(isArcheryArrow(saber, corpusItems), false)

  // Every bow in the list wears RANGE and states a positive delay. No exceptions, no AMMO.
  for (const bow of selectBows(rows, { items: corpusItems })) {
    assert.ok(bow.slots.includes('RANGE'), `${bow.name} is a bow without RANGE`)
    assert.ok(bow.stats.DELAY !== undefined && bow.stats.DELAY > 0, `${bow.name} is a bow without a positive delay`)
    assert.equal(bow.skill, 'Archery', `${bow.name} is a bow without the Archery skill`)
  }
})

test('committed corpus: an AMMO item with no evidence is unknown, not a defaulted arrow', () => {
  // Bridles, bait, drums: AMMO, no skill, no damage, no item type. They must not be arrows.
  const bridle = named('Black Chain Bridle')
  assert.deepEqual(bridle.slots, ['AMMO'])
  assert.equal(bridle.stats.DMG, undefined)
  assert.equal(isArcheryArrow(bridle, corpusItems), false)
  assert.deepEqual(classifyRangedItem(bridle, corpusItems), { kind: 'unknown', evidence: 'none' })

  // And a melee weapon in AMMO stays unknown rather than becoming a projectile.
  assert.deepEqual(classifyRangedItem(named('Brokenskull Club'), corpusItems), { kind: 'unknown', evidence: 'skill' })
})

test('committed corpus: Halfling Knife is genuinely AMBIGUOUS in the game table, and stays thrown on skill', () => {
  // Two ids, two item types (7 and 10). The join refuses to pick — and the SKILL is what decides
  // this item, so the ambiguity costs nothing. That is the honest outcome, asserted rather than hoped.
  const records = Object.values((itemModelsJson as unknown as { byId: Record<string, { name: string; itemtype: number }> }).byId)
    .filter((r) => r.name === 'Halfling Knife')
  const types = new Set(records.map((r) => r.itemtype))
  assert.equal(types.size, 2, `expected Halfling Knife to carry two disagreed item types, got ${[...types]}`)
  assert.deepEqual(corpusItems!.get('halfling knife'), undefined, 'an ambiguous name must corroborate nothing')

  // …and it is still classified, because the skill line is the stronger witness.
  assert.equal(isThrowingWeapon(named('Halfling Knife'), corpusItems), true)
})