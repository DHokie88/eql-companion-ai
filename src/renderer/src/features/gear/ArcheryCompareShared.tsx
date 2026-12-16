// gear/ArcheryCompareShared.tsx — SHARED HELPERS AND COMPONENTS
//
// Extracted from ArcheryComparePanel to satisfy max-lines.

import { type JSX } from 'react'
import { Box, TableCell, Chip } from '@mui/material'
import { Info } from '@mui/icons-material'
import type { TierProvenance, TaggedValue } from '@shared/planner/archeryCompare'

const PROVENANCE_LABELS: Record<TierProvenance['kind'], string> = {
  explicit: 'Explicit (+N)',
  equipped: 'Equipped',
  owned: 'Owned',
  simulated: 'Simulated',
  manual: 'Manual',
  unknown: 'Unknown',
}

export function formatRatio(value: TaggedValue): string {
  if (value.kind === 'unknown') return '-'
  if (value.kind === 'estimate') return `~${value.value.toFixed(3)}`
  return value.value.toFixed(3)
}

export function formatDamage(value: TaggedValue): string {
  if (value.kind === 'unknown') return '-'
  if (value.kind === 'estimate') return `~${Math.round(value.value)}`
  return String(Math.round(value.value))
}

export function formatRange(value: TaggedValue): string {
  // `derived` is a stated-range sum, not a verified scaled figure — render it with a `~` prefix so
  // the column never reads as a verified number (Bobby: do not replace unknown EQL range semantics
  // with a verified numeric claim).
  if (value.kind === 'unknown') return '-'
  if (value.kind === 'derived') return `~${Math.round(value.value)}`
  if (value.kind === 'estimate') return `~${Math.round(value.value)}`
  return String(Math.round(value.value))
}

export function ProvenanceChip({ provenance }: { provenance: TierProvenance }): JSX.Element {
  const label = PROVENANCE_LABELS[provenance.kind]
  let detail = ''
  if (provenance.kind === 'owned' && 'place' in provenance) {
    detail = ` (${provenance.place})`
  } else if (provenance.kind === 'manual' && 'damage' in provenance) {
    detail = ` (${provenance.damage})`
  } else if (provenance.kind !== 'unknown' && 'tier' in provenance) {
    detail = ` (+${provenance.tier})`
  }
  return <Chip label={`${label}${detail}`} size="small" variant="outlined" />
}

export function TaggedValueCell({ value, formatter }: { value: TaggedValue; formatter: (v: TaggedValue) => string }): JSX.Element {
  const isUnknown = value.kind === 'unknown'
  const isDerived = value.kind === 'derived'
  const isEstimate = value.kind === 'estimate'
  const formatted = formatter(value)
  // Both unknown and derived carry a `reason`; surface it as the tooltip so the honest caveat is
  // one hover away rather than buried. Derived values are dimmed like unknown so a stated-range sum
  // never reads with the same confidence as a verified figure.
  // Estimates are also dimmed and show their reason.
  const showHint = isUnknown || isDerived || isEstimate
  return (
    <TableCell align="right" title={showHint ? value.reason : undefined} style={{ opacity: showHint ? 0.6 : 1 }}>
      {formatted}
      {showHint && <Info fontSize="small" sx={{ ml: 0.5, color: 'warning.main', cursor: 'help' }} />}
    </TableCell>
  )
}

export function ArcheryLegend({ equippedBaselineRatio }: { equippedBaselineRatio: TaggedValue | undefined }): JSX.Element {
  return (
    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', p: 1, fontSize: '0.75rem', color: 'text.secondary' }}>
      <span>✓ = verified actual value (manual entry) | ~ = modeled estimate (tier-based, EQL scaling undocumented) | - = unknown/missing data</span>
      <span>Combined Ratio = (Upgraded Bow DMG + Upgraded Arrow DMG) / Bow Delay</span>
      <span>Bow Only Ratio = Upgraded Bow DMG / Bow Delay</span>
      {equippedBaselineRatio && <span>vs Equipped = this bow's Combined Ratio minus equipped bow's Combined Ratio</span>}
    </Box>
  )
}