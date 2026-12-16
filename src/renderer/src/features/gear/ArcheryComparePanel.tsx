// gear/ArcheryComparePanel.tsx — ARCHERY COMPARE PANEL
//
// The main UI for comparing bows and arrows. Integrated into the Gear view
// when an Archery weapon is selected.

import { type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import type { GearRow } from '@shared/planner/gear'
import type { ItemUpgradeState } from '@shared/itemUpgrade'
import type { GearOwnershipMap } from './gearOwnership'
import type { ItemTypeIndex } from '@shared/planner/archeryCompare'
import { useArcheryCompareState } from './useArcheryCompareState'
import { ArcheryControls } from './ArcheryCompareControls'
import { ArcheryCounterpartSelector } from './ArcheryCompareCounterpart'
import { ArcheryTable } from './ArcheryCompareTable'
import { ArcheryLegend } from './ArcheryCompareShared'

interface ArcheryComparePanelProps {
  rows: readonly GearRow[]
  allRows?: readonly GearRow[]
  /**
   * The BASE (unscaled) rows from useGearIndex. When provided, the archery panel uses these for
   * tier calculations instead of the global-upgrade-scaled rows. This prevents double-scaling when
   * GearView has already applied a global +N upgrade before filtering.
   */
  baseRows?: readonly GearRow[]
  arrowRows?: readonly GearRow[]
  globalUpgradeState: ItemUpgradeState
  ownershipMap: GearOwnershipMap | null
  equippedBySlot: ReadonlyMap<string, { key: string; tier?: number }>
  itemTypeIndex: ItemTypeIndex | null
  onClose: () => void
}

export function ArcheryComparePanel({
  rows,
  allRows,
  baseRows,
  arrowRows,
  globalUpgradeState: _globalUpgradeState,
  ownershipMap,
  equippedBySlot,
  itemTypeIndex,
  onClose,
}: ArcheryComparePanelProps): JSX.Element {
  const s = useArcheryCompareState({ rows, allRows, baseRows, arrowRows, ownershipMap, equippedBySlot, itemTypeIndex })

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', p: 2, gap: 2 }}>
      <ArcheryControls
        prefs={s.prefs} setPrefs={s.setPrefs}
        bowSimulatedTier={s.bowSimulatedTier} setBowSimulatedTier={s.setBowSimulatedTier}
        arrowSimulatedTier={s.arrowSimulatedTier} setArrowSimulatedTier={s.setArrowSimulatedTier}
        manualArrowDamage={s.manualArrowDamage} setManualArrowDamage={s.setManualArrowDamage}
        showManualArrow={s.showManualArrow}
        handleSort={s.handleSort} handleModeChange={s.handleModeChange}
        handleBowProvenanceChange={s.handleBowProvenanceChange}
        handleArrowProvenanceChange={s.handleArrowProvenanceChange}
        onClose={onClose}
      />

      <ArcheryCounterpartSelector
        selectedBowKey={s.selectedBowKey} setSelectedBowKey={s.setSelectedBowKey}
        selectedArrowKey={s.selectedArrowKey} setSelectedArrowKey={s.setSelectedArrowKey}
        manualArrowDamage={s.manualArrowDamage} setManualArrowDamage={s.setManualArrowDamage}
        isManualArrowMode={s.isManualArrowMode} setShowManualArrow={s.setShowManualArrow}
        dropdownBows={s.dropdownBows} dropdownArrows={s.dropdownArrows}
        bowProvenances={s.bowProvenances} arrowProvenances={s.arrowProvenances}
      />

      {s.prefs.mode === 'bows' && <Typography variant="subtitle1">Selected bow and three alternatives - same selected arrow</Typography>}
      {s.prefs.mode === 'bows' && <ArcheryTable
        prefs={{ ...s.prefs, mode: 'bows' }}
        sortedBowRows={s.comparisonBowRows} sortedArrowRows={s.sortedArrowRows}
        selectedBowKey={s.selectedBowKey} selectedArrowKey={s.selectedArrowKey}
        handleBowSelect={s.handleBowSelect} handleArrowSelect={s.handleArrowSelect}
        equippedBaselineRatio={s.equippedBaselineRatio}
      />}
      <Typography variant="subtitle1">Arrow upgrades - selected bow</Typography>
      <ArcheryTable
        prefs={{ ...s.prefs, mode: 'arrows' }}
        sortedBowRows={s.comparisonBowRows} sortedArrowRows={s.sortedArrowRows}
        selectedBowKey={s.selectedBowKey} selectedArrowKey={s.selectedArrowKey}
        handleBowSelect={s.handleBowSelect} handleArrowSelect={s.handleArrowSelect}
        equippedBaselineRatio={s.equippedBaselineRatio}
      />

      <ArcheryLegend equippedBaselineRatio={s.equippedBaselineRatio} />
    </Box>
  )
}