// gear/ArcheryCompareControls.tsx — CONTROLS SECTION
//
// Extracted from ArcheryComparePanel to satisfy max-lines-per-function.

import { type JSX } from 'react'
import { Box, IconButton, MenuItem, Select, TextField, Typography, FormControl, InputLabel, Tabs, Tab, Divider } from '@mui/material'
import { Settings } from '@mui/icons-material'
import type { ArcheryCompareMode, TierProvenance, ArcheryComparePrefs } from '@shared/planner/archeryCompare'
import type { ArcheryComparePrefs as ArcheryComparePrefsType } from './areaMemory'

const BOW_PROVENANCE_OPTIONS: { value: TierProvenance['kind']; label: string; hasTier: boolean }[] = [
  { value: 'explicit', label: 'Explicit (+N from name)', hasTier: true },
  { value: 'equipped', label: 'Equipped bow', hasTier: true },
  { value: 'owned', label: 'Highest owned copy', hasTier: true },
  { value: 'simulated', label: 'Simulated tier', hasTier: true },
  { value: 'manual', label: 'Manual damage entry', hasTier: false },
  { value: 'unknown', label: 'Unknown (no data)', hasTier: false },
]

const ARROW_PROVENANCE_OPTIONS: { value: TierProvenance['kind']; label: string; hasTier: boolean }[] = [
  { value: 'explicit', label: 'Explicit (+N from name)', hasTier: true },
  { value: 'equipped', label: 'Equipped arrow', hasTier: true },
  { value: 'owned', label: 'Highest owned copy', hasTier: true },
  { value: 'simulated', label: 'Simulated tier', hasTier: true },
  { value: 'manual', label: 'Manual damage entry', hasTier: false },
  { value: 'unknown', label: 'Unknown (no data)', hasTier: false },
]

export interface ArcheryControlsProps {
  prefs: ArcheryComparePrefsType
  setPrefs: (prefs: ArcheryComparePrefsType) => void
  bowSimulatedTier: number
  setBowSimulatedTier: (tier: number) => void
  arrowSimulatedTier: number
  setArrowSimulatedTier: (tier: number) => void
  manualArrowDamage: string
  setManualArrowDamage: (damage: string) => void
  showManualArrow: boolean
  handleSort: (key: ArcheryComparePrefs['sortKey']) => void
  handleModeChange: (mode: ArcheryCompareMode) => void
  handleBowProvenanceChange: (prov: TierProvenance) => void
  handleArrowProvenanceChange: (prov: TierProvenance) => void
  onClose: () => void
}

export function ArcheryControls({
  prefs,
  setPrefs,
  bowSimulatedTier,
  setBowSimulatedTier,
  arrowSimulatedTier,
  setArrowSimulatedTier,
  manualArrowDamage,
  setManualArrowDamage,
  showManualArrow,
  handleSort,
  handleModeChange,
  handleBowProvenanceChange,
  handleArrowProvenanceChange,
  onClose,
}: ArcheryControlsProps): JSX.Element {
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h6">Archery Compare</Typography>
        <IconButton onClick={onClose} aria-label="Close"><Settings /></IconButton>
      </Box>

      <Tabs value={prefs.mode} onChange={(_, v) => handleModeChange(v as ArcheryCompareMode)}>
        <Tab label="Compare Bows" value="bows" />
        <Tab label="Compare Arrows" value="arrows" />
      </Tabs>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-end' }}>
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Bow Tier Source</InputLabel>
          <Select value={prefs.bowProvenance.kind} label="Bow Tier Source" onChange={(e) => handleBowProvenanceChange({ kind: e.target.value } as TierProvenance)}>
            {BOW_PROVENANCE_OPTIONS.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </Select>
        </FormControl>

        {prefs.bowProvenance.kind === 'simulated' && (
          <TextField size="small" type="number" label="Simulated Bow Tier" value={bowSimulatedTier}
            onChange={e => setBowSimulatedTier(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
            slotProps={{ htmlInput: { min: 0, max: 10, step: 1 } }} sx={{ minWidth: 140 }} />
        )}

        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Arrow Tier Source</InputLabel>
          <Select value={prefs.arrowProvenance.kind} label="Arrow Tier Source" onChange={(e) => handleArrowProvenanceChange({ kind: e.target.value } as TierProvenance)}>
            {ARROW_PROVENANCE_OPTIONS.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </Select>
        </FormControl>

        {prefs.arrowProvenance.kind === 'simulated' && !showManualArrow && (
          <TextField size="small" type="number" label="Simulated Arrow Tier" value={arrowSimulatedTier}
            onChange={e => setArrowSimulatedTier(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
            slotProps={{ htmlInput: { min: 0, max: 10, step: 1 } }} sx={{ minWidth: 140 }} />
        )}

        {showManualArrow && (
          <TextField size="small" type="number" label="Manual Arrow Damage" value={manualArrowDamage}
            onChange={e => setManualArrowDamage(e.target.value)}
            slotProps={{ htmlInput: { min: 0, step: 1 } }} sx={{ minWidth: 180 }} />
        )}

        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel>Sort By</InputLabel>
          <Select value={prefs.sortKey} label="Sort By" onChange={e => handleSort(e.target.value as ArcheryComparePrefs['sortKey'])}>
            <MenuItem value="combinedRatio">Combined Ratio</MenuItem>
            <MenuItem value="bowOnlyRatio">Bow Only Ratio</MenuItem>
            <MenuItem value="arrowDamage">Arrow Damage</MenuItem>
            <MenuItem value="name">Name</MenuItem>
          </Select>
        </FormControl>

        <IconButton onClick={() => setPrefs({ ...prefs, sortDir: prefs.sortDir === 'asc' ? 'desc' : 'asc' })} title="Toggle sort direction">
          {prefs.sortDir === 'asc' ? '↑' : '↓'}
        </IconButton>

        <FormControl size="small">
          <InputLabel>Show Range</InputLabel>
          <Select value={prefs.showCombinedRange.toString()} label="Show Range" onChange={e => setPrefs({ ...prefs, showCombinedRange: e.target.value === 'true' })}>
            <MenuItem value="true">Yes</MenuItem>
            <MenuItem value="false">No</MenuItem>
          </Select>
        </FormControl>
      </Box>

      <Divider />
    </>
  )
}