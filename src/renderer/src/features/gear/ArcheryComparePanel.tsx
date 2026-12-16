// gear/ArcheryComparePanel.tsx — ARCHERY COMPARE PANEL
//
// The main UI for comparing bows and arrows. Integrated into the Gear view
// when an Archery weapon is selected.

import { type JSX, useCallback, useMemo, useState } from 'react'
import { Box, IconButton, MenuItem, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography, FormControl, InputLabel, Chip, Tabs, Tab, Divider } from '@mui/material'
import { Info, Settings, SwapHoriz } from '@mui/icons-material'
import type { GearRow } from '@shared/planner/gear'
import type { ItemUpgradeState } from '@shared/itemUpgrade'
import type { GearOwnershipMap } from './gearOwnership'
import {
  type ArcheryCompareMode,
  type TierProvenance,
  type TaggedValue,
  type BowCompareRow,
  type ArrowCompareRow,
  type ArcheryComparePrefs,
  resolveBowProvenance,
  resolveArrowProvenance,
  computeArcheryPair,
  type ArcheryInput,
} from '@shared/planner/archeryCompare'
import { useRemembered } from './useAreaMemory'
import { DEFAULT_ARCHERY_COMPARE_PREFS, type ArcheryComparePrefs as ArcheryComparePrefsType } from './areaMemory'

// ---- constants --------------------------------------------------------------------------

const PROVENANCE_LABELS: Record<TierProvenance['kind'], string> = {
  explicit: 'Explicit (+N)',
  equipped: 'Equipped',
  owned: 'Owned',
  simulated: 'Simulated',
  manual: 'Manual',
  unknown: 'Unknown',
}

const PROVENANCE_OPTIONS: { value: TierProvenance['kind']; label: string; hasTier: boolean }[] = [
  { value: 'explicit', label: 'Explicit (+N from name)', hasTier: true },
  { value: 'equipped', label: 'Equipped bow', hasTier: true },
  { value: 'owned', label: 'Highest owned copy', hasTier: true },
  { value: 'simulated', label: 'Simulated tier', hasTier: true },
  { value: 'manual', label: 'Manual damage entry', hasTier: false },
  { value: 'unknown', label: 'Unknown (no data)', hasTier: false },
]

// ---- helpers ----------------------------------------------------------------------------

function formatRatio(value: TaggedValue): string {
  if (value.kind === 'unknown') return '-'
  return value.value.toFixed(3)
}

function formatDamage(value: TaggedValue): string {
  if (value.kind === 'unknown') return '-'
  return String(Math.round(value.value))
}

function formatRange(value: TaggedValue): string {
  if (value.kind === 'unknown') return '-'
  return String(Math.round(value.value))
}

function ProvenanceChip({ provenance }: { provenance: TierProvenance }): JSX.Element {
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

function TaggedValueCell({ value, formatter }: { value: TaggedValue; formatter: (v: TaggedValue) => string }): JSX.Element {
  const isUnknown = value.kind === 'unknown'
  const formatted = formatter(value)
  return (
    <TableCell align="right" title={isUnknown ? value.reason : undefined} style={{ opacity: isUnknown ? 0.6 : 1 }}>
      {formatted}
      {isUnknown && <Info fontSize="small" sx={{ ml: 0.5, color: 'warning.main', cursor: 'help' }} />}
    </TableCell>
  )
}

// ---- component --------------------------------------------------------------------------

interface ArcheryComparePanelProps {
  /** All gear rows (filtered to archery bows/arrows by the parent). */
  rows: readonly GearRow[]
  /** All gear rows (unfiltered, for dropdown selectors). */
  allRows?: readonly GearRow[]
  /** Current global upgrade state from the gear view. */
  globalUpgradeState: ItemUpgradeState
  /** Ownership map from gear view. */
  ownershipMap: GearOwnershipMap | null
  /** Equipped items by slot from gear view. */
  equippedBySlot: ReadonlyMap<string, { key: string; tier?: number }>
  /** Called when the panel should close. */
  onClose: () => void
}

export function ArcheryComparePanel({
  rows,
  allRows,
  globalUpgradeState: _globalUpgradeState,
  ownershipMap,
  equippedBySlot,
  onClose,
}: ArcheryComparePanelProps) {
  // Use allRows for dropdowns if provided, otherwise fall back to rows
  const dropdownCorpus = allRows ?? rows
  
  // Filter to archery items - EQO Archery Compare specialized comparison view
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-ARCHERY: because this specialized comparison view filters already-filtered GearView corpus for bow/arrow selection; no served view source yet
  const bows = useMemo(
    () => rows.filter(r => r.skill === 'Archery' && r.stats.DMG !== undefined && r.stats.DELAY !== undefined),
    [rows]
  )
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-ARCHERY: because this specialized comparison view filters already-filtered GearView corpus for bow/arrow selection; no served view source yet
  const arrows = useMemo(
    () => rows.filter(r => r.slots.includes('AMMO') && r.stats.DMG !== undefined),
    [rows]
  )
  
  // Dropdown-specific filters using the unfiltered corpus
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-ARCHERY: because dropdown selectors need unfiltered corpus; no served view source yet
  const dropdownBows = useMemo(
    () => dropdownCorpus.filter(r => r.skill === 'Archery' && r.stats.DMG !== undefined && r.stats.DELAY !== undefined),
    [dropdownCorpus]
  )
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-ARCHERY: because dropdown selectors need unfiltered corpus; no served view source yet
  const dropdownArrows = useMemo(
    () => dropdownCorpus.filter(r => r.slots.includes('AMMO') && r.stats.DMG !== undefined),
    [dropdownCorpus]
  )

  // Persisted preferences
  const [prefs, setPrefs] = useRemembered<ArcheryComparePrefsType>('eq.gear.archeryCompare', (raw) => {
    try {
      const str = typeof raw === 'string' ? raw : '{}'
      const parsed = JSON.parse(str) as Partial<ArcheryComparePrefsType>
      return { ...DEFAULT_ARCHERY_COMPARE_PREFS, ...parsed }
    } catch {
      return DEFAULT_ARCHERY_COMPARE_PREFS
    }
  })

  // Local state
  const [selectedBowKey, setSelectedBowKey] = useState<string | null>(null)
  const [selectedArrowKey, setSelectedArrowKey] = useState<string | null>(null)
  const [bowSimulatedTier, setBowSimulatedTier] = useState(0)
  const [arrowSimulatedTier, setArrowSimulatedTier] = useState(0)
  const [manualArrowDamage, setManualArrowDamage] = useState<string>('')
  const [showManualArrow, setShowManualArrow] = useState(false)
  
  // Determine if manual arrow mode is active (no selected catalog arrow required)
  const isManualArrowMode = showManualArrow && manualArrowDamage !== ''

  // Determine equipped bow
  const equippedBowKey = useMemo(() => {
    const rangeSlot = equippedBySlot.get('RANGE') ?? equippedBySlot.get('PRIMARY')
    return rangeSlot?.key
  }, [equippedBySlot])

  // Resolve provenances for all items
  const bowProvenances = useMemo(() => {
    const map = new Map<string, TierProvenance>()
    for (const bow of bows) {
      const prov = resolveBowProvenance({
        row: bow,
        ownershipMap,
        equippedBowKey,
        simulatedTier: bowSimulatedTier, // Fix: allow tier 0 (defect #3)
        preferEquipped: prefs.bowProvenance.kind === 'equipped' || prefs.bowProvenance.kind === 'owned',
      })
      map.set(bow.key, prov)
    }
    return map
  }, [bows, ownershipMap, equippedBowKey, bowSimulatedTier, prefs.bowProvenance])

  const arrowProvenances = useMemo(() => {
    const map = new Map<string, TierProvenance>()
    for (const arrow of arrows) {
      const prov = resolveArrowProvenance(
        arrow,
        ownershipMap,
        arrowSimulatedTier, // Fix: allow tier 0 (defect #3)
        showManualArrow ? (Number(manualArrowDamage) || undefined) : undefined
      )
      map.set(arrow.key, prov)
    }
    return map
  }, [arrows, ownershipMap, arrowSimulatedTier, showManualArrow, manualArrowDamage])

  // Equipped bow baseline ratio (for comparison diff)
  // Fix defect #4: use RELIABLY EQUIPPED actual tier, not arbitrary simulated tier
  const equippedBaselineRatio = useMemo((): TaggedValue | undefined => {
    if (!equippedBowKey || !selectedArrowKey) return undefined
    const equippedBow = bows.find(b => b.key === equippedBowKey)
    const arrow = arrows.find(a => a.key === selectedArrowKey)
    if (!equippedBow || !arrow) return undefined

    // Use EQUIPPED provenance for baseline (reliable), not simulated
    const eqProv = resolveBowProvenance({
      row: equippedBow,
      ownershipMap,
      equippedBowKey,
      simulatedTier: undefined, // No simulation for baseline
      preferEquipped: true, // Force equipped/owned tier
    })
    
    // For arrow, use the resolved provenance (can be manual/explicit/owned)
    const arrowProv = arrowProvenances.get(selectedArrowKey)
    if (!arrowProv) return undefined
    
    const eqPair = computeArcheryPair({
      bow: { row: { key: equippedBow.key, name: equippedBow.name, dmg: equippedBow.stats.DMG, atkDelay: equippedBow.stats.DELAY, range: equippedBow.stats.RANGE?.toString(), slot: 'RANGE' }, provenance: eqProv },
      arrow: { row: { key: arrow.key, name: arrow.name, dmg: arrow.stats.DMG, atkDelay: undefined, range: arrow.stats.RANGE?.toString(), slot: 'AMMO' }, provenance: arrowProv },
    })
    return eqPair.combinedRatio
  }, [equippedBowKey, selectedArrowKey, bows, arrows, ownershipMap, arrowProvenances])

  // Build comparison rows
  // For bows mode: use selected arrow OR manual arrow damage
  const bowCompareRows = useMemo((): BowCompareRow[] => {
    // If manual arrow mode is active, we can show bows without requiring a selected arrow
    if (!selectedArrowKey && !isManualArrowMode) return []
    
    let arrowProv: TierProvenance
    let arrowInput: ArcheryInput
    
    if (isManualArrowMode) {
      // Manual arrow mode - use manual provenance with entered damage
      const manualDamage = Number(manualArrowDamage) || 0
      arrowProv = { kind: 'manual', damage: manualDamage }
      arrowInput = {
        row: {
          key: 'manual-arrow',
          name: 'Manual Arrow',
          dmg: manualDamage, // Manual damage IS the damage
          atkDelay: undefined,
          range: undefined,
          slot: 'AMMO'
        },
        provenance: arrowProv
      }
    } else {
      // Selected arrow mode
      const arrow = arrows.find(a => a.key === selectedArrowKey)
      if (!arrow || !selectedArrowKey) return []

      const prov = arrowProvenances.get(selectedArrowKey)
      if (!prov) return []
      arrowProv = prov

      arrowInput = { 
        row: { 
          key: arrow.key, 
          name: arrow.name, 
          dmg: arrow.stats.DMG, 
          atkDelay: undefined, 
          range: arrow.stats.RANGE?.toString(), 
          slot: 'AMMO' 
        }, 
        provenance: arrowProv 
      }
    }

    return bows.map(bow => {
      const bowProv = bowProvenances.get(bow.key)
      if (!bowProv) return null
      
      const pair = computeArcheryPair({
        bow: { 
          row: { 
            key: bow.key, 
            name: bow.name, 
            dmg: bow.stats.DMG, 
            atkDelay: bow.stats.DELAY, 
            range: bow.stats.RANGE?.toString(), 
            slot: 'RANGE' 
          }, 
          provenance: bowProv 
        },
        arrow: arrowInput,
        equippedBowBaseline: equippedBaselineRatio ? { combinedRatio: equippedBaselineRatio } : undefined,
      })

      let baselineDiff: TaggedValue | undefined
      if (equippedBaselineRatio && pair.combinedRatio.kind === 'known' && equippedBaselineRatio.kind === 'known') {
        baselineDiff = {
          kind: 'known',
          value: pair.combinedRatio.value - equippedBaselineRatio.value,
          provenance: bowProv,
        }
      }

      return {
        bowKey: bow.key,
        bowName: bow.name,
        bowDamage: bow.stats.DMG,
        bowDelay: bow.stats.DELAY,
        bowRange: bow.stats.RANGE?.toString(),
        upgradedBowDamage: pair.bowResult.upgradedDamage,
        upgradedArrowDamage: pair.arrowResult.upgradedDamage,
        bowOnlyRatio: pair.bowOnlyRatio,
        combinedRatio: pair.combinedRatio,
        combinedRange: pair.combinedRange,
        equippedBaselineDiff: baselineDiff,
        bowProvenance: bowProv,
        arrowProvenance: arrowProv,
      }
    }).filter((row): row is BowCompareRow => row !== null)
  }, [bows, arrows, selectedArrowKey, isManualArrowMode, manualArrowDamage, bowProvenances, arrowProvenances, equippedBaselineRatio])

  const arrowCompareRows = useMemo((): ArrowCompareRow[] => {
    if (!selectedBowKey) return []
    const bow = bows.find(b => b.key === selectedBowKey)
    if (!bow) return []

    const bowProv = bowProvenances.get(selectedBowKey)
    if (!bowProv) return []

    const bowInput: ArcheryInput = { 
      row: { 
        key: bow.key, 
        name: bow.name, 
        dmg: bow.stats.DMG, 
        atkDelay: bow.stats.DELAY, 
        range: bow.stats.RANGE?.toString(), 
        slot: 'RANGE' 
      }, 
      provenance: bowProv 
    }

    return arrows.map(arrow => {
      const arrowProv = arrowProvenances.get(arrow.key)
      if (!arrowProv) return null
      
      const pair = computeArcheryPair({
        bow: bowInput,
        arrow: { 
          row: { 
            key: arrow.key, 
            name: arrow.name, 
            dmg: arrow.stats.DMG, 
            atkDelay: undefined, 
            range: arrow.stats.RANGE?.toString(), 
            slot: 'AMMO' 
          }, 
          provenance: arrowProv 
        },
      })

      return {
        arrowKey: arrow.key,
        arrowName: arrow.name,
        arrowDamage: arrow.stats.DMG,
        arrowRange: arrow.stats.RANGE?.toString(),
        upgradedBowDamage: pair.bowResult.upgradedDamage,
        upgradedArrowDamage: pair.arrowResult.upgradedDamage,
        combinedRatio: pair.combinedRatio,
        combinedRange: pair.combinedRange,
        bowProvenance: bowProv,
        arrowProvenance: arrowProv,
      }
    }).filter((row): row is ArrowCompareRow => row !== null)
  }, [bows, arrows, selectedBowKey, bowProvenances, arrowProvenances])

  // Sorting - EQO Archery Compare presentation logic
   
  const sortedBowRows = useMemo(() => {
    // eslint-disable-next-line complexity -- JOS-ARCHERY: switch-based sorting with multiple sort keys
    return [...bowCompareRows].sort((a, b) => {
      let av: number | undefined, bv: number | undefined
      switch (prefs.sortKey) {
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
          return prefs.sortDir === 'asc' ? a.bowName.localeCompare(b.bowName) : b.bowName.localeCompare(a.bowName)
      }
      if (av === undefined || bv === undefined) return 0
      if (av === bv) return a.bowName.localeCompare(b.bowName)
      return prefs.sortDir === 'asc' ? (av - bv) : (bv - av)
    })
  }, [bowCompareRows, prefs.sortKey, prefs.sortDir])

   
  const sortedArrowRows = useMemo(() => {
    // eslint-disable-next-line complexity -- JOS-ARCHERY: switch-based sorting with multiple sort keys
    return [...arrowCompareRows].sort((a, b) => {
      let av: number | undefined, bv: number | undefined
      switch (prefs.sortKey) {
        case 'combinedRatio':
          av = a.combinedRatio.kind === 'known' ? a.combinedRatio.value : -Infinity
          bv = b.combinedRatio.kind === 'known' ? b.combinedRatio.value : -Infinity
          break
        case 'arrowDamage':
          av = a.upgradedArrowDamage.kind === 'known' ? a.upgradedArrowDamage.value : -Infinity
          bv = b.upgradedArrowDamage.kind === 'known' ? b.upgradedArrowDamage.value : -Infinity
          break
        case 'name':
          return prefs.sortDir === 'asc' ? a.arrowName.localeCompare(b.arrowName) : b.arrowName.localeCompare(a.arrowName)
      }
      if (av === undefined || bv === undefined) return 0
      if (av === bv) return a.arrowName.localeCompare(b.arrowName)
      return prefs.sortDir === 'asc' ? (av - bv) : (bv - av)
    })
  }, [arrowCompareRows, prefs.sortKey, prefs.sortDir])

  // Handlers
  const handleSort = useCallback((key: ArcheryComparePrefs['sortKey']) => {
    setPrefs({
      ...prefs,
      sortKey: key,
      sortDir: prefs.sortKey === key && prefs.sortDir === 'desc' ? 'asc' : 'desc',
    })
  }, [prefs, setPrefs])

  const handleModeChange = useCallback((mode: ArcheryCompareMode) => {
    setPrefs({ ...prefs, mode })
  }, [prefs, setPrefs])

  const handleBowProvenanceChange = useCallback((prov: TierProvenance) => {
    setPrefs({ ...prefs, bowProvenance: prov })
    if (prov.kind === 'simulated' && 'tier' in prov) setBowSimulatedTier(prov.tier)
  }, [prefs, setPrefs])

  const handleArrowProvenanceChange = useCallback((prov: TierProvenance) => {
    setPrefs({ ...prefs, arrowProvenance: prov })
    if (prov.kind === 'simulated' && 'tier' in prov) setArrowSimulatedTier(prov.tier)
    if (prov.kind === 'manual') setShowManualArrow(true)
    else setShowManualArrow(false)
  }, [prefs, setPrefs])

  // Selection handlers: independent selection, no cross-clearing (defect #2 fix)
  // Both modes need dual selection: bows mode pins arrow across bows, arrows mode pins bow across arrows
  const handleBowSelect = useCallback((key: string | null) => {
    setSelectedBowKey(key)
  }, [])

  const handleArrowSelect = useCallback((key: string | null) => {
    setSelectedArrowKey(key)
  }, [])

  // ---- render ---------------------------------------------------------------------------

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', p: 2, gap: 2 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h6">Archery Compare</Typography>
        <IconButton onClick={onClose} aria-label="Close">
          <Settings />
        </IconButton>
      </Box>

      {/* Mode tabs */}
      <Tabs value={prefs.mode} onChange={(_, v) => handleModeChange(v as ArcheryCompareMode)}>
        <Tab label="Compare Bows" value="bows" />
        <Tab label="Compare Arrows" value="arrows" />
      </Tabs>

      {/* Controls */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-end' }}>
        {/* Bow provenance selector (defect #3 fix: use kind as value, not JSON.stringify) */}
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Bow Tier Source</InputLabel>
          <Select
            value={prefs.bowProvenance.kind}
            label="Bow Tier Source"
            onChange={(e) => handleBowProvenanceChange({ kind: e.target.value } as TierProvenance)}
          >
            {PROVENANCE_OPTIONS.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        {/* Simulated tier input for bow */}
        {prefs.bowProvenance.kind === 'simulated' && (
          <TextField
            size="small"
            type="number"
            label="Simulated Bow Tier"
            value={bowSimulatedTier}
            onChange={e => {
              const tier = Math.max(0, Math.min(10, Number(e.target.value) || 0))
              setBowSimulatedTier(tier)
            }}
            slotProps={{ htmlInput: { min: 0, max: 10, step: 1 } }}
            sx={{ minWidth: 140 }}
          />
        )}

        {/* Arrow provenance selector (defect #3 fix: use kind as value, not JSON.stringify) */}
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Arrow Tier Source</InputLabel>
          <Select
            value={prefs.arrowProvenance.kind}
            label="Arrow Tier Source"
            onChange={(e) => handleArrowProvenanceChange({ kind: e.target.value } as TierProvenance)}
          >
            {PROVENANCE_OPTIONS.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        {/* Simulated tier input for arrow */}
        {prefs.arrowProvenance.kind === 'simulated' && !showManualArrow && (
          <TextField
            size="small"
            type="number"
            label="Simulated Arrow Tier"
            value={arrowSimulatedTier}
            onChange={e => {
              const tier = Math.max(0, Math.min(10, Number(e.target.value) || 0))
              setArrowSimulatedTier(tier)
            }}
            slotProps={{ htmlInput: { min: 0, max: 10, step: 1 } }}
            sx={{ minWidth: 140 }}
          />
        )}

        {/* Manual arrow damage */}
        {showManualArrow && (
          <TextField
            size="small"
            type="number"
            label="Manual Arrow Damage"
            value={manualArrowDamage}
            onChange={e => {
              setManualArrowDamage(e.target.value)
              // Manual damage is passed to resolveArrowProvenance, not stored as provenance here
            }}
            slotProps={{ htmlInput: { min: 0, step: 1 } }}
            sx={{ minWidth: 180 }}
          />
        )}

        {/* Sort controls */}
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

      {/* Selected counterpart display with dropdowns */}
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', p: 2, bgcolor: 'background.default', borderRadius: 1 }}>
        {/* Arrow selection dropdown */}
        <FormControl size="small" sx={{ minWidth: 250 }}>
          <InputLabel>Select Arrow</InputLabel>
          <Select
            value={selectedArrowKey || (isManualArrowMode ? 'manual' : '')}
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
            { }
            {arrows.map(arrow => (
              <MenuItem key={arrow.key} value={arrow.key}>
                {arrow.name}
              </MenuItem>
            ))}
            <MenuItem value="manual">Manual Arrow Damage</MenuItem>
          </Select>
        </FormControl>
        
        {/* Manual arrow damage input */}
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
        
        {/* Bow selection dropdown */}
        <FormControl size="small" sx={{ minWidth: 250 }}>
          <InputLabel>Select Bow</InputLabel>
          <Select
            value={selectedBowKey || ''}
            label="Select Bow"
            onChange={(e) => setSelectedBowKey(e.target.value || null)}
          >
            <MenuItem value="">-- None --</MenuItem>
            { }
            {bows.map(bow => (
              <MenuItem key={bow.key} value={bow.key}>
                {bow.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        
        {/* Show selected items */}
        {selectedArrowKey && (() => {
          const arrow = arrows.find(a => a.key === selectedArrowKey)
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
          const bow = bows.find(b => b.key === selectedBowKey)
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

      {/* Table */}
      <TableContainer sx={{ flex: 1, minHeight: 0 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {prefs.mode === 'bows' ? (
                <>
                  <TableCell>Bow</TableCell>
                  <TableCell align="right">Bow DMG</TableCell>
                  <TableCell align="right">Bow Delay</TableCell>
                  <TableCell align="right">Bow Only Ratio</TableCell>
                  <TableCell align="right">Arrow DMG</TableCell>
                  <TableCell align="right">Combined Ratio</TableCell>
                  {prefs.showCombinedRange && <TableCell align="right">Combined Range</TableCell>}
                  {equippedBaselineRatio && <TableCell align="right">vs Equipped</TableCell>}
                  <TableCell>Bow Provenance</TableCell>
                  <TableCell>Arrow Provenance</TableCell>
                </>
              ) : (
                <>
                  <TableCell>Arrow</TableCell>
                  <TableCell align="right">Arrow DMG</TableCell>
                  <TableCell align="right">Bow DMG</TableCell>
                  <TableCell align="right">Combined Ratio</TableCell>
                  {prefs.showCombinedRange && <TableCell align="right">Combined Range</TableCell>}
                  <TableCell>Bow Provenance</TableCell>
                  <TableCell>Arrow Provenance</TableCell>
                </>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {prefs.mode === 'bows' ? (
              sortedBowRows.map(row => (
                <TableRow
                  key={row.bowKey}
                  hover
                  onClick={() => handleBowSelect(row.bowKey)}
                  style={{ backgroundColor: selectedBowKey === row.bowKey ? 'action.selected' : undefined }}
                >
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2">{row.bowName}</Typography>
                      {selectedBowKey === row.bowKey && <Chip label="Pinned" size="small" color="primary" variant="outlined" />}
                    </Box>
                  </TableCell>
                  <TableCell align="right">{formatDamage(row.upgradedBowDamage)}</TableCell>
                  <TableCell align="right">{row.bowDelay ?? '-'}</TableCell>
                  <TaggedValueCell value={row.bowOnlyRatio} formatter={v => formatRatio(v)} />
                  <TaggedValueCell value={row.upgradedArrowDamage} formatter={v => formatDamage(v)} />
                  <TaggedValueCell value={row.combinedRatio} formatter={v => formatRatio(v)} />
                  {prefs.showCombinedRange && <TaggedValueCell value={row.combinedRange} formatter={v => formatRange(v)} />}
                  {equippedBaselineRatio && row.equippedBaselineDiff && (
                    <TableCell align="right" style={{ color: row.equippedBaselineDiff.value >= 0 ? 'success.main' : 'error.main' }}>
                      {row.equippedBaselineDiff.value >= 0 ? '+' : ''}{row.equippedBaselineDiff.value.toFixed(3)}
                    </TableCell>
                  )}
                  <TableCell><ProvenanceChip provenance={row.bowProvenance} /></TableCell>
                  <TableCell><ProvenanceChip provenance={row.arrowProvenance} /></TableCell>
                </TableRow>
              ))
            ) : (
              sortedArrowRows.map(row => (
                <TableRow
                  key={row.arrowKey}
                  hover
                  onClick={() => handleArrowSelect(row.arrowKey)}
                  style={{ backgroundColor: selectedArrowKey === row.arrowKey ? 'action.selected' : undefined }}
                >
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2">{row.arrowName}</Typography>
                      {selectedArrowKey === row.arrowKey && <Chip label="Pinned" size="small" color="primary" variant="outlined" />}
                    </Box>
                  </TableCell>
                  <TaggedValueCell value={row.upgradedArrowDamage} formatter={v => formatDamage(v)} />
                  <TaggedValueCell value={row.upgradedBowDamage} formatter={v => formatDamage(v)} />
                  <TaggedValueCell value={row.combinedRatio} formatter={v => formatRatio(v)} />
                  {prefs.showCombinedRange && <TaggedValueCell value={row.combinedRange} formatter={v => formatRange(v)} />}
                  <TableCell><ProvenanceChip provenance={row.bowProvenance} /></TableCell>
                  <TableCell><ProvenanceChip provenance={row.arrowProvenance} /></TableCell>
                </TableRow>
              ))
            )}
            {(prefs.mode === 'bows' ? sortedBowRows : sortedArrowRows).length === 0 && (
              <TableRow>
                <TableCell colSpan={prefs.mode === 'bows' ? 9 : 6} align="center" sx={{ py: 3 }}>
                  {prefs.mode === 'bows'
                    ? 'No bows found. Select an arrow first.'
                    : 'No arrows found. Select a bow first.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Legend */}
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', p: 1, fontSize: '0.75rem', color: 'text.secondary' }}>
        <span>✓ = verified base stats | ~ = estimated from simulation | - = unknown/missing data</span>
        <span>Combined Ratio = (Upgraded Bow DMG + Upgraded Arrow DMG) / Bow Delay</span>
        <span>Bow Only Ratio = Upgraded Bow DMG / Bow Delay</span>
        {equippedBaselineRatio && <span>vs Equipped = this bow's Combined Ratio minus equipped bow's Combined Ratio</span>}
      </Box>
    </Box>
  )
}

// ---- end ----------------------------------------------------------------------------------