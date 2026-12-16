// planner/archeryCompare/sort.ts — COMPARISON ROW SORTING
//
// Pure functions to sort comparison rows. Lives in shared/ so the renderer
// never sorts domain data (ruling 4).

import type { BowCompareRow, ArrowCompareRow } from './types'

export type SortKey = 'combinedRatio' | 'bowOnlyRatio' | 'arrowDamage' | 'name'
export type SortDir = 'asc' | 'desc'

/** Sort bow comparison rows by the given key and direction. */
export function sortBowRows(rows: readonly BowCompareRow[], key: SortKey, dir: SortDir): BowCompareRow[] {
  return [...rows].sort((a, b) => {
    let av: number | undefined, bv: number | undefined
    switch (key) {
      case 'combinedRatio':
        av = a.combinedRatio.kind === 'known' ? a.combinedRatio.value : -Infinity
        bv = b.combinedRatio.kind === 'known' ? b.combinedRatio.value : -Infinity
        break
      case 'bowOnlyRatio':
        av = a.bowOnlyRatio.kind === 'known' ? a.bowOnlyRatio.value : -Infinity
        bv = b.bowOnlyRatio.kind === 'known' ? b.bowOnlyRatio.value : -Infinity
        break
      case 'arrowDamage':
        av = a.upgradedArrowDamage.kind === 'known' ? a.upgradedArrowDamage.value : -Infinity
        bv = b.upgradedArrowDamage.kind === 'known' ? b.upgradedArrowDamage.value : -Infinity
        break
      case 'name':
        return dir === 'asc' ? a.bowName.localeCompare(b.bowName) : b.bowName.localeCompare(a.bowName)
    }
    if (av === undefined || bv === undefined) return 0
    if (av === bv) return a.bowName.localeCompare(b.bowName)
    return dir === 'asc' ? (av - bv) : (bv - av)
  })
}

/** Sort arrow comparison rows by the given key and direction. */
export function sortArrowRows(rows: readonly ArrowCompareRow[], key: SortKey, dir: SortDir): ArrowCompareRow[] {
  return [...rows].sort((a, b) => {
    let av: number | undefined, bv: number | undefined
    switch (key) {
      case 'combinedRatio':
        av = a.combinedRatio.kind === 'known' ? a.combinedRatio.value : -Infinity
        bv = b.combinedRatio.kind === 'known' ? b.combinedRatio.value : -Infinity
        break
      case 'arrowDamage':
        av = a.upgradedArrowDamage.kind === 'known' ? a.upgradedArrowDamage.value : -Infinity
        bv = b.upgradedArrowDamage.kind === 'known' ? b.upgradedArrowDamage.value : -Infinity
        break
      case 'name':
        return dir === 'asc' ? a.arrowName.localeCompare(b.arrowName) : b.arrowName.localeCompare(a.arrowName)
    }
    if (av === undefined || bv === undefined) return 0
    if (av === bv) return a.arrowName.localeCompare(b.arrowName)
    return dir === 'asc' ? (av - bv) : (bv - av)
  })
}