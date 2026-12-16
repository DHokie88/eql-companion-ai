// gear/ArcheryPanelSection.tsx — ARCHERY PANEL WRAPPER
//
// Extracted from GearView to keep the main component under the 100-code-line
// function ceiling. Renders the Archery Compare panel when open.

import { type JSX } from 'react'
import { Box } from '@mui/material'
import type { GearRow } from '@shared/planner/gear'
import type { ItemUpgradeState } from '@shared/itemUpgrade'
import type { GearOwnershipMap } from './gearOwnership'
import type { ItemTypeIndex } from '@shared/planner/gear'
import { ArcheryComparePanel } from './ArcheryComparePanel'

export interface ArcheryPanelSectionProps {
  open: boolean
  tableRows: readonly GearRow[]
  allRows: readonly GearRow[]
  upgradeState: ItemUpgradeState
  ownershipMap: GearOwnershipMap | null
  equippedBySlot: ReadonlyMap<string, { key: string; tier?: number }>
  itemTypeIndex: ItemTypeIndex | null
  onClose: () => void
}

export function ArcheryPanelSection({
  open,
  tableRows,
  allRows,
  upgradeState,
  ownershipMap,
  equippedBySlot,
  itemTypeIndex,
  onClose,
}: ArcheryPanelSectionProps): JSX.Element | null {
  if (!open) return null
  return (
    <Box data-testid="gear-archery-panel" sx={{ flexGrow: 1, minWidth: 0, minHeight: 0, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}>
      <ArcheryComparePanel
        rows={tableRows}
        allRows={allRows}
        globalUpgradeState={upgradeState}
        ownershipMap={ownershipMap}
        equippedBySlot={equippedBySlot}
        itemTypeIndex={itemTypeIndex}
        onClose={onClose}
      />
    </Box>
  )
}