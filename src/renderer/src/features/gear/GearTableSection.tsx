// gear/GearTableSection.tsx — TABLE BODY SECTION
//
// Extracted from GearView to keep the main component under the 100-code-line
// function ceiling. Renders the GearTable with windowing and the empty state.

import { type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import type { GearRow } from '@shared/planner/gear'
import type { GearCompareData } from './gearData'
import type { GearOwnershipMap } from './gearOwnership'
import type { GearSort, GearSortKey } from './gearFilter'
import type { GearColumn } from './gearColumns'
import GearTable, { ROW_HEIGHT } from './GearTable'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { isGearTextSort } from './gearFilter'

interface TableState {
  rows: GearRow[]
  columns: GearColumn[]
  sort: GearSort
  hiddenByEra: number
  hiddenByOwned: number
  hiddenByClasses: number
}

function nextSort(sort: GearSort, key: GearSortKey): GearSort {
  if (sort.key === key) return { key, dir: sort.dir === 'desc' ? 'asc' : 'desc' }
  return { key, dir: isGearTextSort(key) ? 'asc' : 'desc' }
}

function emptyText(ready: boolean, refused: boolean, table: TableState, weaponMode: boolean): string {
  if (refused) return 'This build cannot read the gear index it was served - it states a newer version.'
  if (!ready) return 'Reading the item database…'
  if (table.hiddenByOwned > 0) {
    return `Nothing here is owned - ${String(table.hiddenByOwned)} items match the other filters. Ownership is read from your newest /outputfile inventory dump.`
  }
  if (table.hiddenByEra > 0) {
    return `No gear matches these filters - but ${String(table.hiddenByEra)} items are hidden by the Current era toggle above.`
  }
  if (table.hiddenByClasses > 0) {
    return `No gear matches these filters - but ${String(table.hiddenByClasses)} items match once the Classes picker is cleared. An item whose page states no class list is never hidden by it.`
  }
  return weaponMode
    ? 'No weapons match these filters. Adjust the filters or turn off Weapons to see other gear.'
    : 'No gear matches these filters.'
}

export interface GearTableSectionProps {
  hidden: boolean
  table: TableState
  ownershipMap: GearOwnershipMap | null
  ownedHint: string
  compare: GearCompareData
  ready: boolean
  refused: boolean
  weaponMode: boolean
  onOpenLoot?: (item: string) => void
  onPreview?: (item: string) => void
  onToggleWish?: (row: GearRow, wished: boolean) => void
  wished: ReadonlySet<string>
  scrollRef: React.RefObject<HTMLDivElement | null>
  setSort: (sort: GearSort) => void
}

export function GearTableSection({
  hidden, table, ownershipMap, ownedHint, compare, ready, refused, weaponMode,
  onOpenLoot, onPreview, onToggleWish, wished, scrollRef, setSort,
}: GearTableSectionProps): JSX.Element {
  const win = useWindowedRows({ count: table.rows.length, rowHeight: ROW_HEIGHT, scrollRef })
  if (hidden) return <></>
  return (
    <Box
      ref={scrollRef}
      data-testid="gear-list"
      sx={{
        flexGrow: 1,
        minWidth: 0,
        minHeight: 0,
        overflow: 'auto',
        border: 1,
        borderColor: 'divider',
        borderRadius: 1
      }}
    >
      <GearTable
        rows={table.rows}
        columns={table.columns}
        win={win}
        sort={table.sort}
        ownership={ownershipMap}
        ownedHint={ownedHint}
        onSort={(key) => setSort(nextSort(table.sort, key))}
        onOpenLoot={onOpenLoot} onPreview={onPreview}
        onToggleWish={onToggleWish}
        wished={wished}
        compare={compare}
      />
      {table.rows.length === 0 && (
        <Typography variant="body2" color="text.secondary" data-testid="gear-empty" sx={{ p: 2 }}>
          {emptyText(ready, refused, table, weaponMode)}
        </Typography>
      )}
    </Box>
  )
}