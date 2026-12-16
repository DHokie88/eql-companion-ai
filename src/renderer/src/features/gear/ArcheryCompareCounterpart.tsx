// gear/ArcheryCompareCounterpart.tsx — COUNTERPART SELECTOR
//
// Extracted from ArcheryComparePanel to satisfy max-lines-per-function.

import React, { type JSX } from 'react'
import { Box, MenuItem, Select, TextField, Typography, FormControl, InputLabel, Chip } from '@mui/material'
import type { GearRow } from '@shared/planner/gear'
import type { TierProvenance } from '@shared/planner/archeryCompare'
import { ProvenanceChip } from './ArcheryCompareShared'

export interface ArcheryCounterpartSelectorProps {
  selectedBowKey: string | null
  setSelectedBowKey: (key: string | null) => void
  selectedArrowKey: string | null
  setSelectedArrowKey: (key: string | null) => void
  manualArrowDamage: string
  setManualArrowDamage: (damage: string) => void
  isManualArrowMode: boolean
  setShowManualArrow: (show: boolean) => void
  dropdownBows: readonly GearRow[]
  dropdownArrows: readonly GearRow[]
  bowProvenances: ReadonlyMap<string, TierProvenance>
  arrowProvenances: ReadonlyMap<string, TierProvenance>
}

export function ArcheryCounterpartSelector({
  selectedBowKey,
  setSelectedBowKey,
  selectedArrowKey,
  setSelectedArrowKey,
  manualArrowDamage,
  setManualArrowDamage,
  isManualArrowMode,
  setShowManualArrow,
  dropdownBows,
  dropdownArrows,
  bowProvenances,
  arrowProvenances,
}: ArcheryCounterpartSelectorProps): JSX.Element {
  return (
    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', p: 2, bgcolor: 'background.default', borderRadius: 1 }}>
      <FormControl size="small" sx={{ minWidth: 250 }}>
        <InputLabel>Select Arrow</InputLabel>
        <Select
          value={selectedArrowKey ?? (isManualArrowMode ? 'manual' : '')}
          label="Select Arrow"
          onChange={(e) => {
            const val = e.target.value
            if (val === 'manual') {
              setShowManualArrow(true)
              setSelectedArrowKey(null)
            } else {
              setShowManualArrow(false)
              setManualArrowDamage('')
              setSelectedArrowKey(val || null)
            }
          }}
        >
          <MenuItem value="">-- None --</MenuItem>
          {dropdownArrows.map(arrow => (
            <MenuItem key={arrow.key} value={arrow.key}>{arrow.name}</MenuItem>
          ))}
          <MenuItem value="manual">Manual Arrow Damage</MenuItem>
        </Select>
      </FormControl>
      
      {isManualArrowMode && (
        <TextField
          size="small"
          type="number"
          label="Manual Arrow Damage"
          value={manualArrowDamage}
          onChange={e => setManualArrowDamage(e.target.value)}
          slotProps={{ htmlInput: { min: 0, step: 1 } }}
          sx={{ minWidth: 180 }}
        />
      )}
      
      <FormControl size="small" sx={{ minWidth: 250 }}>
        <InputLabel>Select Bow</InputLabel>
        <Select
          value={selectedBowKey ?? ''}
          label="Select Bow"
          onChange={(e) => setSelectedBowKey(e.target.value ?? null)}
        >
          <MenuItem value="">-- None --</MenuItem>
          {dropdownBows.map(bow => (
            <MenuItem key={bow.key} value={bow.key}>{bow.name}</MenuItem>
          ))}
        </Select>
      </FormControl>
      
      {selectedArrowKey && (() => {
        const arrow = dropdownArrows.find(a => a.key === selectedArrowKey)
        const arrowProv = arrowProvenances.get(selectedArrowKey)
        if (!arrow || !arrowProv) return null
        return (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 2 }}>
            <Typography variant="caption">Pinned: {arrow.name}</Typography>
            <ProvenanceChip provenance={arrowProv} />
          </Box>
        )
      })()}
      {isManualArrowMode && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 2 }}>
          <Typography variant="caption">Manual: {manualArrowDamage || '0'} damage</Typography>
          <Chip label="Manual" size="small" variant="outlined" />
        </Box>
      )}
      {selectedBowKey && (() => {
        const bow = dropdownBows.find(b => b.key === selectedBowKey)
        const bowProv = bowProvenances.get(selectedBowKey)
        if (!bow || !bowProv) return null
        return (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 2 }}>
            <Typography variant="caption">Pinned: {bow.name}</Typography>
            <ProvenanceChip provenance={bowProv} />
          </Box>
        )
      })()}
    </Box>
  )
}