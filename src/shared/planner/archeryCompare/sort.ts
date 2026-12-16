// planner/archeryCompare/sort.ts — COMPARISON ROW SORTING
//
// Pure functions to sort comparison rows. Lives in shared/ so the renderer
// never sorts domain data (ruling 4).

import type { BowCompareRow, ArrowCompareRow, TaggedValue } from './types'

export type SortKey = 'combinedRatio' | 'bowOnlyRatio' | 'arrowDamage' | 'name'
export type SortDir = 'asc' | 'desc'

/** Extract a sortable number from a TaggedValue. Unknown sorts last (-Infinity). Estimates sort by their numeric value. */
function sortableNumber(tv: TaggedValue): number {
  if (tv.kind === 'unknown') return -Infinity
  return tv.value
}

/** Compare two numbers in the given direction, with name tiebreak. */
function compareNumbers(av: number, bv: number, dir: SortDir, names: readonly [string, string]): number {
  if (av === bv) return names[0].localeCompare(names[1])
  if (av === -Infinity) return 1
  if (bv === -Infinity) return -1
  return dir === 'asc' ? av - bv : bv - av
}

/** Sort bow comparison rows by the given key and direction. */
export function sortBowRows(rows: readonly BowCompareRow[], key: SortKey, dir: SortDir): BowCompareRow[] {
  return [...rows].sort((a, b) => {
    if (key === 'name') return dir === 'asc' ? a.bowName.localeCompare(b.bowName) : b.bowName.localeCompare(a.bowName)
    const av = key === 'combinedRatio' ? sortableNumber(a.combinedRatio)
      : key === 'bowOnlyRatio' ? sortableNumber(a.bowOnlyRatio)
      : sortableNumber(a.upgradedArrowDamage)
    const bv = key === 'combinedRatio' ? sortableNumber(b.combinedRatio)
      : key === 'bowOnlyRatio' ? sortableNumber(b.bowOnlyRatio)
      : sortableNumber(b.upgradedArrowDamage)
    return compareNumbers(av, bv, dir, [a.bowName, b.bowName])
  })
}

/** Sort arrow comparison rows by the given key and direction. */
export function sortArrowRows(rows: readonly ArrowCompareRow[], key: SortKey, dir: SortDir): ArrowCompareRow[] {
  return [...rows].sort((a, b) => {
    if (key === 'name') return dir === 'asc' ? a.arrowName.localeCompare(b.arrowName) : b.arrowName.localeCompare(a.arrowName)
    const av = key === 'combinedRatio' ? sortableNumber(a.combinedRatio) : sortableNumber(a.upgradedArrowDamage)
    const bv = key === 'combinedRatio' ? sortableNumber(b.combinedRatio) : sortableNumber(b.upgradedArrowDamage)
    return compareNumbers(av, bv, dir, [a.arrowName, b.arrowName])
  })
}