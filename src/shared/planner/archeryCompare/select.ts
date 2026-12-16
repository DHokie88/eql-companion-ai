// planner/archeryCompare/select.ts — ARCHERY ITEM DETECTION
//
// The questions the Archery Compare panel asks, answered from GearRow data. Lives in shared/ so the
// renderer never filters domain data (ruling 4).
//
// WHAT CHANGED AND WHY, MEASURED ON THE COMMITTED CORPUS. `isArcheryArrow` used to be
// `slots.includes('AMMO') && DMG`, which admitted 91 rows of which **31 are thrown** — Halfling
// Knife, Throwing Knife, Throwing Boulder, Shuriken, Skipping Stone, Velium Spear of Impaling and
// 25 more, every one of them `Slot: RANGE AMMO` with a `Skill: Throwing…` line. A knife was being
// offered as an arrow and adding its damage to a bow's ratio. `isArcheryBow` had the mirror defect:
// it tested `skill === 'Archery' && DMG && DELAY` with NO slot at all, so `Blessed Champion Arrows`
// (`Slot: AMMO`, `Skill: Archery`, `Atk Delay: 0`, `DMG: 11`) answered true for BOW *and* for ARROW.
// Both are fixed here, and both are pinned against the real corpus rather than a fixture.
//
// THE EVIDENCE IS WEIGHED IN `ranged.ts`. This file stays the panel's door; the witnesses — the
// page's `Skill:` line and the game's own `itemtype` — live there so a second caller cannot arrive
// at a different verdict from this one.

import type { GearRow } from '../gear'
import { classifyRanged, type ItemTypeIndex, type RangedClassification } from './ranged'
import type { BowCompareRow } from './types'

/**
 * A bow. The four conditions `classifyRanged` puts behind `kind === 'bow'`, in words:
 *
 *   1. the item occupies RANGE. A bow is worn in the ranged slot; an arrow is not, whatever its
 *      skill line says. (`Coldain Crossbow` and `Breezeboot's Frigid Gnasher` are RANGE+PRIMARY and
 *      ARE bows — the weapon is what is being used.)
 *   2. it states the Archery skill. `Wind Saber` is a bow on this evidence.
 *   3. it states a finite POSITIVE attack delay. `Atk Delay: 0` is an ARROW's stated zero — and
 *      reading 0 as "no delay stated" is exactly how `Blessed Champion Arrows` became a bow.
 *   4. it states a damage.
 *
 * NOT tested: the absence of AMMO. An item that states Archery and wears AMMO is an arrow, and the
 * classifier keeps it out of the bow list on the RANGE condition alone.
 *
 * `items` is the optional item-type corroboration index; it is threaded through so a caller asking
 * one row at a time gets the SAME verdict the selectors give a corpus (see `ArcherySelectors`).
 */
export function isArcheryBow(row: GearRow, items?: ItemTypeIndex | null): boolean {
  return classifyRanged(row, items).kind === 'bow'
}

/**
 * An arrow: classified as one by the witnesses in `ranged.ts`, AND stating a damage.
 *
 * The damage requirement stays because an arrow with no damage cannot feed a ratio. The
 * classification is what keeps the skill-less genuine arrows — `Shardwing Arrow`, `Blessed Guardian
 * Arrows`, the twelve `Arrow of …` pages — discoverable, on their game item type rather than on the
 * slot they happen to occupy.
 */
export function isArcheryArrow(row: GearRow, items?: ItemTypeIndex | null): boolean {
  return classifyRanged(row, items).kind === 'arrow' && row.stats.DMG !== undefined
}

/**
 * A thrown weapon — stars, knives, axes, javelins, spears, boulders, stones. Exposed as its OWN
 * category so a caller can list or exclude it, and deliberately carrying NO ranking number: there is
 * no bow in front of a thrown weapon and its damage is not comparable to an arrow's, so any score
 * here would be invented. See `ranged.ts` for the witnesses.
 */
export function isThrowingWeapon(row: GearRow, items?: ItemTypeIndex | null): boolean {
  return classifyRanged(row, items).kind === 'throwing'
}

/** The full verdict for one row, for a caller that wants to say WHY (`RangedClassification`). */
export function classifyRangedItem(row: GearRow, items?: ItemTypeIndex | null): RangedClassification {
  return classifyRanged(row, items)
}

/**
 * The optional item-type corroboration table. The caller that holds `itemModels.json` builds the
 * index (`buildGearIndex` does and serves it) and passes it here; `undefined` means no table was
 * supplied and the classifier falls back to the skill line alone.
 */
export interface ArcherySelectors {
  readonly items?: ItemTypeIndex | null
}

/** Filter a corpus to bows. */
export function selectBows(rows: readonly GearRow[], opts?: ArcherySelectors): GearRow[] {
  return rows.filter((row) => classifyRanged(row, opts?.items).kind === 'bow')
}

/**
 * Filter a corpus to arrows.
 *
 * A thrown weapon is NEVER in this list, whatever it wears and whatever damage it states — that is
 * the point of the change. Neither is an `unknown`: an item the witnesses place nowhere among the
 * ranged kinds is left out rather than defaulted in, because an arrow the evidence does not support
 * would put a knife's damage into a ratio.
 */
export function selectArrows(rows: readonly GearRow[], opts?: ArcherySelectors): GearRow[] {
  return rows.filter((row) => classifyRanged(row, opts?.items).kind === 'arrow' && row.stats.DMG !== undefined)
}

/** The ten strongest stated physical arrow damages; qualified damage does not enter this ranking. */
export function selectTopArrows(rows: readonly GearRow[], opts?: ArcherySelectors): GearRow[] {
  return selectArrows(rows, opts).sort((a, b) =>
    (b.stats.DMG ?? -Infinity) - (a.stats.DMG ?? -Infinity) || a.name.localeCompare(b.name)
  ).slice(0, 10)
}

/** Restrict the top-arrow corpus to the keys that passed Gear's ammo filters. */
export function eligibleTopArrows(top: readonly GearRow[], eligible: readonly GearRow[]): GearRow[] {
  const allowed = new Set(eligible.map(row => row.key))
  return top.filter(row => allowed.has(row.key))
}

/** A pinned bow remains comparable even if the current Gear filters hide it. */
export function withPinnedBow(eligible: readonly GearRow[], all: readonly GearRow[], key: string | null): readonly GearRow[] {
  if (!key || eligible.some(row => row.key === key)) return eligible
  const pinned = all.find(row => row.key === key)
  return pinned ? [pinned, ...eligible] : eligible
}

/** Keep the selected bow first, followed by at most three alternatives in existing sort order. */
export function selectComparisonBows(rows: readonly BowCompareRow[], selected: string | null): BowCompareRow[] {
  if (!selected) return rows.slice(0, 4)
  const chosen = rows.find(row => row.bowKey === selected)
  if (!chosen) return []
  return [chosen, ...rows.filter(row => row.bowKey !== selected).slice(0, 3)]
}

/**
 * Filter a corpus to thrown weapons. SEPARATE from the two lists above and never merged into them;
 * a caller that does not render throwers simply does not call this.
 */
export function selectThrowing(rows: readonly GearRow[], opts?: ArcherySelectors): GearRow[] {
  return rows.filter((row) => classifyRanged(row, opts?.items).kind === 'throwing')
}