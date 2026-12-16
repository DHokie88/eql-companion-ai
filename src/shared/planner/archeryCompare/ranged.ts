// planner/archeryCompare/ranged.ts — WHAT A RANGED ITEM IS, AND ON WHAT EVIDENCE
//
// WHY THIS IS NOT IN select.ts. `select.ts` answers the two questions the Archery Compare panel
// asks ("which rows are bows", "which rows are arrows") and stays a two-function file. The
// question the owner asked next — "is this a BOW, an ARROW, or something thrown, and how do you
// KNOW" — needs a vocabulary, a set of witnesses and an honest answer for the case where the
// witnesses disagree. That is this file; `select.ts` imports the verdict from here and keeps its
// own exported signatures.
//
// THE DEFECT THIS REPLACES, MEASURED. `selectArrows` was `slots.includes('AMMO') && DMG`. On the
// committed corpus that admitted 91 rows, of which **31 are thrown**: Halfling Knife, Throwing
// Knife, Throwing Axe, Throwing Boulder, Shuriken, Skipping Stone, Velium Spear of Impaling,
// Shissar Fangs, and 23 more — every one `Slot: RANGE AMMO` with a `Skill: Throwing…` line and a
// damage. A knife was being offered as an arrow and adding its damage to a bow's ratio.
//
// THE WITNESSES, IN THE ORDER THEY ARE WEIGHED (strongest first). Nothing below guesses from a
// slot: a `Slot:` line says where an item is WORN, and every one of the 31 throwers above wears
// AMMO, so the slot is the one signal in this file that cannot tell an arrow from a knife.
//
//   1. THE SKILL LINE. The wiki's own `Skill:` is a statement about how the item is used, and it is
//      already folded by `shared/planner/weaponType.ts` into `ARCHERY` / `THROWING` (plus the melee
//      types). This is the primary witness and it is what `selectBows` already rests on.
//   2. THE GAME'S OWN ITEM TYPE, from `main/data/itemModels.json`. Measured over the committed
//      corpus, `itemtype` is a clean discriminator on exactly the population that needs it:
//
//        itemtype 27 — every one of the 55 unanimous AMMO+DMG rows that state no throwing skill is
//                      an arrow (Arrow of Fire, Shardwing Arrow, Blessed Guardian Arrows, the CLASS
//                      n arrows, Velium Bolt …). 55 for 55.
//        itemtype  5 — bows (Longbow, Short Bow, Sarnak War Bow, Wind Saber …).
//        itemtype  7 / 19 — thrown weapons (Throwing Knife, Shuriken, Javelin, Spear, Boulder).
//        itemtype 10 — CLOTH ARMOR. It is NOT a ranged type, and an AMMO row carrying it is
//                      contradicted rather than confirmed.
//
//      The join is by NAME, through the same `itemKey` fold `ipc/itemLookIndex.ts` uses, and it is
//      only ever CORROBORATION. Two honest limits are stated in the code and pinned in the tests:
//      the table is keyed by the game's item id and an item PAGE has none, so the name join is
//      approximate; and 1,018 names in that table carry more than one id. A name whose ids DISAGREE
//      about the item type (`Halfling Knife` is both 7 and 10; `Throwing Knife` is both 7 and 10) is
//      AMBIGUOUS and contributes nothing — it never picks a winner and never breaks a tie.
//
//   3. NOTHING. An item with no skill line and no item-type evidence is `unknown`, and `unknown` is
//      a real answer that the caller has to handle. It is not collapsed into "arrow" and not
//      collapsed into "not an arrow".
//
// NO COMPARABLE SCORE FOR THROWERS. A thrown weapon has its own DMG and its own delay and is used
// by a different skill; there is no bow in front of it. `RangedClass.throwing` therefore carries no
// ranking number and `select.ts` offers no score for a thrower — the owner's ruling was that
// throwing is OPTIONAL and must never be ranked by pretending it is comparable.
//
// PURE and ELECTRON-FREE, like every file in this directory.

import type { GearRow } from '../gear'
import { weaponTypeOf, type WeaponType } from '../weaponType'

/**
 * What the evidence says an item is. `unknown` is the honest answer for an item the corpus places
 * nowhere among the ranged kinds, and callers MUST handle it rather than defaulting it.
 */
export const RANGED_CLASSES = ['bow', 'arrow', 'throwing', 'unknown'] as const

export type RangedClass = (typeof RANGED_CLASSES)[number]

/**
 * WHY the answer is the answer. A verdict with no reason is a guess wearing a label, so every
 * classification carries the witness that produced it.
 */
export const RANGED_EVIDENCE = [
  /** the page's own `Skill:` line, folded by `weaponTypeOf` */
  'skill',
  /** the game's `itemtype` from itemModels, unanimous under this name */
  'itemType',
  /** the page states no skill and the item type is absent or contradicted */
  'none'
] as const

export type RangedEvidence = (typeof RANGED_EVIDENCE)[number]

/** One item's ranged verdict: the class, and what the class rests on. */
export interface RangedClassification {
  kind: RangedClass
  evidence: RangedEvidence
}

/**
 * THE GAME'S ITEM TYPE, RE-KEYED BY NAME (the `ipc/itemLookIndex.ts` precedent, narrowed to one
 * field). A name maps to the SET of item types its ids agree on; when those ids disagree, the set
 * has more than one member and the join is AMBIGUOUS — reported by being an empty answer, never by
 * picking the lowest, the highest or the newest.
 *
 * Built from whatever table the caller supplies, so `buildGearIndex` can inject the committed one
 * and a test can inject a fixture. `undefined` means "no table was supplied", which is not the same
 * as "the table says nothing about this item": both answer no corroboration, and neither invents.
 *
 * SERIALIZABLE DATA ONLY — no methods. This crosses Electron IPC (via `GearIndexPayload.itemTypeIndex`),
 * and `structuredClone` (which Electron uses) cannot clone functions. The lookup is a plain Map access.
 */
export type ItemTypeIndex = Map<string, readonly number[]>

/** The item-type numbers the committed corpus actually uses for the ranged kinds (see the header). */
export const ITEM_TYPE_ARROW = 27
export const ITEM_TYPE_BOW = 5
export const ITEM_TYPE_THROWN = [7, 19] as const

/**
 * THE ITEM-NAME FOLD, the same one `ipc/itemLookIndex.ts` uses for the same table: lower case, with
 * the ` +N` item level taken off at the counting boundary. It has to be this fold and not a bare
 * `toLowerCase()` because a `GearRow.name` is already through `itemKey` — `Cloak of Flames +4` and
 * `cloak of flames` are one item — and keying the table on the raw name would silently miss every
 * tiered row, which is how the first draft of this file lost all 47 genuine skill-less arrows.
 *
 * EXPORTED so tests (and any caller that needs to look up the folded key directly) can use the
 * same fold. The index keys are already folded; a direct Map lookup must apply this first.
 */
export function itemTypeNameKey(name: string): string {
  return name.replace(/ \+\d+$/, '').trim().toLowerCase()
}

/**
 * THE ITEM-TYPE INDEX over a `itemModels.json`-shaped table, or null for a table that is not one.
 *
 * Ambiguity is decided HERE, once, at build: a name whose records disagree about `itemtype` answers
 * `[]` forever after. Deciding it per lookup would re-derive the same answer per row and would let
 * two callers disagree about what "ambiguous" means.
 *
 * RETURNS A PLAIN MAP — serializable data only, no methods. This crosses Electron IPC via
 * `GearIndexPayload.itemTypeIndex`.
 */
function buildTypeMap(
  table: Readonly<Record<string, { name?: string; itemtype?: number }>>
): Map<string, Set<number>> {
  const types = new Map<string, Set<number>>()
  for (const record of Object.values(table)) {
    const name = typeof record?.name === 'string' ? record.name : ''
    const type = typeof record?.itemtype === 'number' ? record.itemtype : null
    if (name === '' || type === null) continue
    const key = itemTypeNameKey(name)
    const set = types.get(key)
    if (set) set.add(type)
    else types.set(key, new Set([type]))
  }
  return types
}

export function itemTypeIndexFrom(
  table: Readonly<Record<string, { name?: string; itemtype?: number }>> | undefined
): ItemTypeIndex | null {
  if (table === undefined || table === null || typeof table !== 'object') return null
  const types = buildTypeMap(table)
  // Convert to a serializable Map<string, readonly number[]> — only UNANIMOUS sets survive.
  const out = new Map<string, readonly number[]>()
  for (const [key, set] of types) {
    if (set.size === 1) out.set(key, [...set])
    // Ambiguous (size > 1) and unknown are simply not in the map; lookup returns undefined -> empty.
  }
  return out
}

const THROWN_TYPES: ReadonlySet<number> = new Set<number>(ITEM_TYPE_THROWN)

/** Does this unanimous item-type set say "thrown"? */
function isThrownType(types: readonly number[]): boolean {
  return types.length > 0 && types.every((t) => THROWN_TYPES.has(t))
}

/** Does this unanimous item-type set say "arrow"? */
function isArrowType(types: readonly number[]): boolean {
  return types.length > 0 && types.every((t) => t === ITEM_TYPE_ARROW)
}

/** Does this unanimous item-type set say "bow"? */
function isBowType(types: readonly number[]): boolean {
  return types.length > 0 && types.every((t) => t === ITEM_TYPE_BOW)
}

/**
 * THE ONE CLASSIFICATION, from the witnesses in order.
 *
 * The skill line wins because it is the wiki's own statement about the item and because
 * `selectBows` already rests on it — a bow test that disagreed with this one would be two answers
 * to one question.
 *
 * THE ITEM TYPE IS CORROBORATION, NOT A GATE, and that is the whole shape of this function. It is
 * consulted only where the skill line is SILENT, and it can only ever say "this is an arrow/bow/
 * thrower" or "I have nothing to say". It never VETOES: an AMMO row whose name the table does not
 * know stays `unknown` and is not turned into a knife, and a caller that supplies no table at all
 * gets the same `unknown` rather than a silently smaller arrow list. Degrading to `unknown` is the
 * safe direction here — the defect being fixed was a knife reaching the arrow list, and `unknown`
 * cannot cause that.
 *
 * `Brokenskull Club` is the case the slot cannot answer: it states `Skill: 2H Blunt` while wearing
 * AMMO, and a stated melee skill is a positive witness that the item type may not overrule.
 */
export function classifyRanged(row: GearRow, items?: ItemTypeIndex | null): RangedClassification {
  const skill = weaponTypeOf(row.skill ?? '')
  if (skill !== null) return classifyBySkill(row, skill)
  return classifyByItemTypes(row, items)
}

/**
 * The skill is stated, so it decides the ranged kinds. A stated melee skill is NOT a ranged item and
 * is answered `unknown` here — the caller's own weapon-type filter is the door for those, and this
 * function must not start ranking a club among arrows because it happens to sit in AMMO.
 */
function classifyBySkill(row: GearRow, skill: WeaponType): RangedClassification {
  if (skill === 'THROWING') return { kind: 'throwing', evidence: 'skill' }
  if (skill === 'ARCHERY') return classifyArchery(row)
  return { kind: 'unknown', evidence: 'skill' }
}

/**
 * Archery is stated, and the slot says whether it is the weapon or the ammunition. Both are true of
 * the corpus: 57 Archery rows are RANGE-only (bows) and 12 are AMMO (arrows, including
 * `Blessed Champion Arrows`, which states `Skill: Archery Atk Delay: 0` — a zero delay is a STATED
 * zero and is kept as one). Two rows are RANGE+PRIMARY (Coldain Crossbow, Breezeboot's Frigid
 * Gnasher) and are bows: the weapon is what is being used.
 *
 * AN ARROW NEVER MASQUERADES AS A BOW. The AMMO-only shape is rejected here on the slot alone, and
 * the bow shape below additionally demands a finite POSITIVE delay — so `Blessed Champion Arrows`
 * (`Slot: AMMO`, `Skill: Archery`, `Atk Delay: 0`, `DMG: 11`) can only ever be an arrow. That is
 * the shape that used to answer `true` to BOTH selectors, because the old bow test never looked at
 * the slot and read a stated `0` as "a delay is present".
 *
 * The item-type index is deliberately NOT consulted here. The skill line is a positive witness and
 * the slot settles which of the two archery kinds it is; asking the game's table a second question
 * about an item the wiki has already answered would be a second verdict on one fact.
 */
function classifyArchery(row: GearRow): RangedClassification {
  if (row.slots.includes('AMMO') && !row.slots.includes('RANGE')) return { kind: 'arrow', evidence: 'skill' }
  if (!row.slots.includes('RANGE')) return { kind: 'unknown', evidence: 'skill' }
  return isBowShaped(row) ? { kind: 'bow', evidence: 'skill' } : { kind: 'unknown', evidence: 'skill' }
}

/**
 * Does this row have the SHAPE of a bow: a damage and a finite, positive attack delay?
 *
 * The positivity is not a style choice. Every one of the 59 Archery RANGE rows in the committed
 * corpus states a positive delay, so nothing is lost by requiring one — and the 12 AMMO arrows
 * include six that state `Atk Delay: 0`. A bow that swings in zero time is not a bow; `0` here is
 * the wiki stating an arrow's zero, and treating it as "a delay is present" is the masquerade.
 */
function isBowShaped(row: GearRow): boolean {
  const delay = row.stats.DELAY
  return row.stats.DMG !== undefined && delay !== undefined && Number.isFinite(delay) && delay > 0
}

/**
 * No skill line. The item type is the only witness left, and it is asked for an UNANIMOUS answer:
 * a name whose ids disagree answers `[]` and lands in `unknown`.
 *
 * This is the branch that keeps `Shardwing Arrow`, `Blessed Guardian Arrows`, `Steel Guardian
 * Arrows` and the twelve `Arrow of …` pages discoverable as arrows. All 47 skill-less AMMO+DMG rows
 * in the committed corpus are itemtype 27 with no dissent, so none of them is rejected — and none
 * of them is accepted on the strength of the slot alone.
 */
function classifyByItemTypes(
  row: GearRow,
  items: ItemTypeIndex | null | undefined
): RangedClassification {
  if (items === null || items === undefined) return { kind: 'unknown', evidence: 'none' }
  const key = itemTypeNameKey(row.name)
  const types = items.get(key) ?? []
  if (types.length === 0) return { kind: 'unknown', evidence: 'none' }
  if (isArrowType(types)) return { kind: 'arrow', evidence: 'itemType' }
  if (isThrownType(types)) return { kind: 'throwing', evidence: 'itemType' }
  if (isBowType(types)) return { kind: 'bow', evidence: 'itemType' }
  return { kind: 'unknown', evidence: 'none' }
}