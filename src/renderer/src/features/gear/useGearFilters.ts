// gear/useGearFilters.ts — FILTER AND DEFERRAL HOOK FOR GEAR VIEW
//
// Extracted from GearView to keep the main component under the 100-code-line
// function ceiling. Holds the deferrals, visible controls, and filter derivation.

import { useDeferredValue, useMemo } from 'react'
import { ITEM_UPGRADE_BASE, type ItemUpgradeState } from '@shared/itemUpgrade'
import type { GearRow } from '@shared/planner/gear'
import type { ClassAbbr } from '../../../../shared/classCombo'
import { controlsVisible, inertFilters, type GearControl } from './gearPrefs'
import { useEraHidden, useOwned } from './gearData'
import { ownedCellText, ownershipFor, type GearOwnershipMap } from './gearOwnership'
import type { GearFilters, GearFilterDeps } from './gearFilter'

function stateKey(state: ItemUpgradeState): string {
  return `${String(state.full)}:${String(state.fraction)}`
}

function parseStateKey(key: string): ItemUpgradeState {
  const [full, fraction] = key.split(':')
  return { full: Number(full), fraction: Number(fraction) }
}

export interface UseGearFiltersArgs {
  text: string
  upgradeState: ItemUpgradeState
  own: GearFilters
  classes: ClassAbbr[]
  controls: GearControl[] | null
  ownershipMap: GearOwnershipMap | null
}

export interface GearFiltersResult {
  visible: ReadonlySet<GearControl>
  state: ItemUpgradeState
  filters: GearFilters
  deps: GearFilterDeps
}

export function useGearFilters({ text, upgradeState, own, classes, controls, ownershipMap }: UseGearFiltersArgs): GearFiltersResult {
  const deferredText = useDeferredValue(text)
  const deferredState = useDeferredValue(stateKey(upgradeState))
  const visible = useMemo(() => controlsVisible(controls ?? []), [controls])
  const state = useMemo(
    () => (visible.has('upgrade') ? parseStateKey(deferredState) : ITEM_UPGRADE_BASE),
    [deferredState, visible]
  )
  const filters = useMemo(
    () => inertFilters({ ...own, text: deferredText, classes }, visible),
    [own, deferredText, classes, visible]
  )
  const era = useEraHidden()
  const owned = useOwned(ownershipMap)
  const deps = useMemo(
    () => ({ ...era, ...owned, ownedText: (row: GearRow) => ownershipMap === null ? '' : ownedCellText(ownershipFor(ownershipMap, row)) }),
    [era, owned, ownershipMap]
  )
  return { visible, state, filters, deps }
}