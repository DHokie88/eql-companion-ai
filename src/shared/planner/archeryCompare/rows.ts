// planner/archeryCompare/rows.ts — COMPARISON ROW BUILDING
//
// Pure functions that build the bow/arrow comparison rows from resolved
// provenances. Lives in shared/ so the renderer never filters or maps domain
// data with side-effectful logic (ruling 4), and so the row-building math is
// node-testable without a DOM.

import type { GearRow } from '../gear'
import { computeArcheryPair } from './provenance'
import type {
  ArcheryInput,
  BowCompareRow,
  ArrowCompareRow,
  TaggedValue,
  TierProvenance,
} from './types'

/** Project a GearRow into the ArcheryInput row shape the pair computer wants. */
function toInputRow(row: GearRow, slot: 'RANGE' | 'AMMO'): ArcheryInput['row'] {
  return {
    key: row.key,
    name: row.name,
    dmg: row.stats.DMG,
    atkDelay: slot === 'RANGE' ? row.stats.DELAY : undefined,
    range: row.stats.RANGE?.toString(),
    slot,
  }
}

/** Validate manual arrow damage string. Returns number if valid, undefined if invalid/empty. */
export function parseManualArrowDamage(value: string): number | undefined {
  if (value === '') return undefined
  const num = Number(value)
  if (!Number.isFinite(num)) return undefined
  if (num < 0) return undefined
  return num
}

/** Resolve the pinned arrow input for bows-mode: manual damage or the selected catalog arrow. */
function resolveArrowInput(opts: {
  isManualArrowMode: boolean
  manualArrowDamage: string
  selectedArrowKey: string | null
  arrows: readonly GearRow[]
  arrowProvenances: ReadonlyMap<string, TierProvenance>
}): { arrowInput: ArcheryInput; arrowProv: TierProvenance } | null {
  if (opts.isManualArrowMode) {
    const manualDamage = parseManualArrowDamage(opts.manualArrowDamage)
    if (manualDamage === undefined) return null
    const arrowProv: TierProvenance = { kind: 'manual', damage: manualDamage }
    return {
      arrowProv,
      arrowInput: {
        row: { key: 'manual-arrow', name: 'Manual Arrow', dmg: manualDamage, atkDelay: undefined, range: undefined, slot: 'AMMO' },
        provenance: arrowProv,
      },
    }
  }
  const key = opts.selectedArrowKey
  if (!key) return null
  const arrow = opts.arrows.find(a => a.key === key)
  if (!arrow) return null
  const arrowProv = opts.arrowProvenances.get(key)
  if (!arrowProv) return null
  return { arrowInput: { row: toInputRow(arrow, 'AMMO'), provenance: arrowProv }, arrowProv }
}

/** Build the bows-mode comparison rows: one arrow pinned across every bow. */
export function buildBowCompareRows(opts: {
  bows: readonly GearRow[]
  arrows: readonly GearRow[]
  selectedArrowKey: string | null
  isManualArrowMode: boolean
  manualArrowDamage: string
  bowProvenances: ReadonlyMap<string, TierProvenance>
  arrowProvenances: ReadonlyMap<string, TierProvenance>
  equippedBaselineRatio: TaggedValue | undefined
}): BowCompareRow[] {
  const { bows, equippedBaselineRatio } = opts
  const arrow = resolveArrowInput(opts)
  if (!arrow) return []
  const { arrowInput, arrowProv } = arrow

  const rows: BowCompareRow[] = []
  for (const bow of bows) {
    const bowProv = opts.bowProvenances.get(bow.key)
    if (!bowProv) continue

    const pair = computeArcheryPair({
      bow: { row: toInputRow(bow, 'RANGE'), provenance: bowProv },
      arrow: arrowInput,
      equippedBowBaseline: equippedBaselineRatio ? { combinedRatio: equippedBaselineRatio } : undefined,
    })

    let baselineDiff: TaggedValue | undefined
    if (equippedBaselineRatio && pair.combinedRatio.kind !== 'unknown' && equippedBaselineRatio.kind !== 'unknown') {
      baselineDiff = {
        kind: pair.combinedRatio.kind === 'estimate' || equippedBaselineRatio.kind === 'estimate' ? 'estimate' : 'known',
        value: pair.combinedRatio.value - equippedBaselineRatio.value,
        provenance: bowProv,
      }
    }

    rows.push({
      bowKey: bow.key,
      bowName: bow.name,
      bowDamage: bow.stats.DMG,
      bowDelay: bow.stats.DELAY,
      bowRange: bow.stats.RANGE?.toString(),
      upgradedBowDamage: pair.bowResult.upgradedDamage,
      upgradedArrowDamage: pair.arrowResult.upgradedDamage,
      totalDamage: pair.totalDamage,
      bowOnlyRatio: pair.bowOnlyRatio,
      combinedRatio: pair.combinedRatio,
      combinedRange: pair.combinedRange,
      equippedBaselineDiff: baselineDiff,
      bowProvenance: bowProv,
      arrowProvenance: arrowProv,
    })
  }
  return rows
}

/** Build the arrows-mode comparison rows: one bow pinned across every arrow. */
export function buildArrowCompareRows(opts: {
  bows: readonly GearRow[]
  arrows: readonly GearRow[]
  selectedBowKey: string | null
  bowProvenances: ReadonlyMap<string, TierProvenance>
  arrowProvenances: ReadonlyMap<string, TierProvenance>
}): ArrowCompareRow[] {
  const { bows, arrows, selectedBowKey } = opts
  if (!selectedBowKey) return []
  const bow = bows.find(b => b.key === selectedBowKey)
  if (!bow) return []
  const bowProv = opts.bowProvenances.get(selectedBowKey)
  if (!bowProv) return []

  const bowInput: ArcheryInput = { row: toInputRow(bow, 'RANGE'), provenance: bowProv }

  const rows: ArrowCompareRow[] = []
  for (const arrow of arrows) {
    const arrowProv = opts.arrowProvenances.get(arrow.key)
    if (!arrowProv) continue

    const pair = computeArcheryPair({
      bow: bowInput,
      arrow: { row: toInputRow(arrow, 'AMMO'), provenance: arrowProv },
    })

    rows.push({
      arrowKey: arrow.key,
      arrowName: arrow.name,
      qualifiedDamage: arrow.qualifiedDamage,
      arrowDamage: arrow.stats.DMG,
      arrowRange: arrow.stats.RANGE?.toString(),
      upgradedBowDamage: pair.bowResult.upgradedDamage,
      upgradedArrowDamage: pair.arrowResult.upgradedDamage,
      totalDamage: pair.totalDamage,
      bowDelay: bow.stats.DELAY,
      bowOnlyRatio: pair.bowOnlyRatio,
      combinedRatio: pair.combinedRatio,
      combinedRange: pair.combinedRange,
      bowProvenance: bowProv,
      arrowProvenance: arrowProv,
    })
  }
  return rows
}