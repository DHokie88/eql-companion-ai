// gear/ArcheryCompareTable.tsx — COMPARISON TABLE
//
// Extracted from ArcheryComparePanel to satisfy max-lines-per-function.

import { type JSX } from 'react'
import { Box, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography, Chip } from '@mui/material'
import type { BowCompareRow, ArrowCompareRow, TaggedValue } from '@shared/planner/archeryCompare'
import type { ArcheryComparePrefs as ArcheryComparePrefsType } from './areaMemory'
import { ProvenanceChip, TaggedValueCell, formatRatio, formatDamage, formatRange } from './ArcheryCompareShared'

interface TableProps {
  prefs: ArcheryComparePrefsType
  sortedBowRows: readonly BowCompareRow[]
  sortedArrowRows: readonly ArrowCompareRow[]
  selectedBowKey: string | null
  selectedArrowKey: string | null
  handleBowSelect: (key: string | null) => void
  handleArrowSelect: (key: string | null) => void
  equippedBaselineRatio: TaggedValue | undefined
}

function BowHeader({ showRange, showBaseline }: { showRange: boolean; showBaseline: boolean }): JSX.Element {
  return (
    <>
      <TableCell>Bow</TableCell>
      <TableCell align="right">Bow DMG</TableCell>
      <TableCell align="right">Bow Delay</TableCell>
      <TableCell align="right">Bow Only Ratio</TableCell>
      <TableCell align="right">Arrow DMG</TableCell>
      <TableCell align="right">Total DMG</TableCell>
      <TableCell align="right">Combined Ratio</TableCell>
      {showRange && <TableCell align="right">Combined Range</TableCell>}
      {showBaseline && <TableCell align="right">vs Equipped</TableCell>}
      <TableCell>Bow Provenance</TableCell>
      <TableCell>Arrow Provenance</TableCell>
    </>
  )
}

function ArrowHeader({ showRange }: { showRange: boolean }): JSX.Element {
  return (
    <>
      <TableCell>Arrow</TableCell>
      <TableCell align="right">Arrow DMG</TableCell>
      <TableCell align="right">Bow DMG</TableCell>
      <TableCell align="right">Total DMG</TableCell>
      <TableCell align="right">Bow Delay</TableCell>
      <TableCell align="right">Bow Only Ratio</TableCell>
      <TableCell align="right">Combined Ratio</TableCell>
      {showRange && <TableCell align="right">Combined Range</TableCell>}
      <TableCell>Bow Provenance</TableCell>
      <TableCell>Arrow Provenance</TableCell>
      <TableCell>Elemental / bane (stated separately)</TableCell>
    </>
  )
}

function BowRow({ row, isSelected, onSelect, showRange, showBaseline }: {
  row: BowCompareRow; isSelected: boolean; onSelect: () => void; showRange: boolean; showBaseline: boolean
}): JSX.Element {
  return (
    <TableRow hover onClick={onSelect} style={{ backgroundColor: isSelected ? 'action.selected' : undefined }}>
      <TableCell>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2">{row.bowName}</Typography>
          {isSelected && <Chip label="Pinned" size="small" color="primary" variant="outlined" />}
        </Box>
      </TableCell>
      <TableCell align="right">{formatDamage(row.upgradedBowDamage)}</TableCell>
      <TableCell align="right">{row.bowDelay ?? '-'}</TableCell>
      <TaggedValueCell value={row.bowOnlyRatio} formatter={formatRatio} />
      <TaggedValueCell value={row.upgradedArrowDamage} formatter={formatDamage} />
      <TaggedValueCell value={row.totalDamage} formatter={formatDamage} />
      <TaggedValueCell value={row.combinedRatio} formatter={formatRatio} />
      {showRange && <TaggedValueCell value={row.combinedRange} formatter={formatRange} />}
      {showBaseline && row.equippedBaselineDiff && (
        <TableCell align="right" style={{ color: row.equippedBaselineDiff.value >= 0 ? 'success.main' : 'error.main' }}>
          {row.equippedBaselineDiff.value >= 0 ? '+' : ''}{row.equippedBaselineDiff.value.toFixed(3)}
        </TableCell>
      )}
      <TableCell><ProvenanceChip provenance={row.bowProvenance} /></TableCell>
      <TableCell><ProvenanceChip provenance={row.arrowProvenance} /></TableCell>
    </TableRow>
  )
}

function ArrowRow({ row, isSelected, onSelect, showRange }: {
  row: ArrowCompareRow; isSelected: boolean; onSelect: () => void; showRange: boolean
}): JSX.Element {
  return (
    <TableRow hover onClick={onSelect} style={{ backgroundColor: isSelected ? 'action.selected' : undefined }}>
      <TableCell>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2">{row.arrowName}</Typography>
          {isSelected && <Chip label="Pinned" size="small" color="primary" variant="outlined" />}
        </Box>
      </TableCell>
      <TaggedValueCell value={row.upgradedArrowDamage} formatter={formatDamage} />
      <TaggedValueCell value={row.upgradedBowDamage} formatter={formatDamage} />
      <TaggedValueCell value={row.totalDamage} formatter={formatDamage} />
      <TableCell align="right">{row.bowDelay ?? '-'}</TableCell>
      <TaggedValueCell value={row.bowOnlyRatio} formatter={formatRatio} />
      <TaggedValueCell value={row.combinedRatio} formatter={formatRatio} />
      {showRange && <TaggedValueCell value={row.combinedRange} formatter={formatRange} />}
      <TableCell><ProvenanceChip provenance={row.bowProvenance} /></TableCell>
      <TableCell><ProvenanceChip provenance={row.arrowProvenance} /></TableCell>
      <TableCell>{row.qualifiedDamage?.length ? row.qualifiedDamage.map(d => `${d.key.replace('_DMG', '')}: ${d.text}`).join(', ') : '-'}</TableCell>
    </TableRow>
  )
}

export function ArcheryTable({
  prefs, sortedBowRows, sortedArrowRows, selectedBowKey, selectedArrowKey,
  handleBowSelect, handleArrowSelect, equippedBaselineRatio,
}: TableProps): JSX.Element {
  const isBows = prefs.mode === 'bows'
  const rows = isBows ? sortedBowRows : sortedArrowRows
  const showRange = prefs.showCombinedRange
  const showBaseline = !!equippedBaselineRatio

  return (
    <TableContainer sx={{ flex: 1, minHeight: 0 }}>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            {isBows ? <BowHeader showRange={showRange} showBaseline={showBaseline} /> : <ArrowHeader showRange={showRange} />}
          </TableRow>
        </TableHead>
        <TableBody>
          {isBows
            ? sortedBowRows.map(row => (
                <BowRow key={row.bowKey} row={row} isSelected={selectedBowKey === row.bowKey}
                  onSelect={() => handleBowSelect(row.bowKey)} showRange={showRange} showBaseline={showBaseline} />
              ))
            : sortedArrowRows.map(row => (
                <ArrowRow key={row.arrowKey} row={row} isSelected={selectedArrowKey === row.arrowKey}
                  onSelect={() => handleArrowSelect(row.arrowKey)} showRange={showRange} />
              ))
          }
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={isBows ? (showRange ? 11 : showBaseline ? 10 : 9) : (showRange ? 9 : 8)} align="center" sx={{ py: 3 }}>
                {isBows ? 'No bows found. Select an arrow first.' : 'No arrows found. Select a bow first.'}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  )
}