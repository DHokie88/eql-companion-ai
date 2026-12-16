// planner/archeryCompare/select.ts — ARCHERY ITEM DETECTION
//
// Pure functions to identify bows and arrows from GearRow data.
// Lives in shared/ so the renderer never filters domain data (ruling 4).

import type { GearRow } from '../gear'

/** A bow: states the Archery skill and a damage/delay pair. */
export function isArcheryBow(row: GearRow): boolean {
  return row.skill === 'Archery' && row.stats.DMG !== undefined && row.stats.DELAY !== undefined
}

/** An arrow: occupies the AMMO slot and states a damage. */
export function isArcheryArrow(row: GearRow): boolean {
  return row.slots.includes('AMMO') && row.stats.DMG !== undefined
}

/** Filter a corpus to bows. */
export function selectBows(rows: readonly GearRow[]): GearRow[] {
  return rows.filter(isArcheryBow)
}

/** Filter a corpus to arrows. */
export function selectArrows(rows: readonly GearRow[]): GearRow[] {
  return rows.filter(isArcheryArrow)
}