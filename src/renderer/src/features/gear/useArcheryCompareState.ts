// gear/useArcheryCompareState.ts — STATE HOOK FOR ARCHERY COMPARE
//
// Extracted from ArcheryComparePanel to satisfy max-lines-per-function.

import { useCallback, useMemo, useState } from 'react'
import type { GearRow } from '@shared/planner/gear'
import type { GearOwnershipMap } from './gearOwnership'
import {
  type TierProvenance,
  type TaggedValue,
  resolveBowProvenance,
  resolveArrowProvenance,
  computeArcheryPair,
  selectBows,
  selectArrows,
  sortBowRows,
  sortArrowRows,
  buildBowCompareRows,
  buildArrowCompareRows,
  parseManualArrowDamage,
} from '@shared/planner/archeryCompare'
import { useRemembered } from './useAreaMemory'
import { DEFAULT_ARCHERY_COMPARE_PREFS, type ArcheryComparePrefs as ArcheryComparePrefsType } from './areaMemory'

export interface UseArcheryCompareStateOptions {
  rows: readonly GearRow[]
  allRows?: readonly GearRow[]
  ownershipMap: GearOwnershipMap | null
  equippedBySlot: ReadonlyMap<string, { key: string; tier?: number }>
}

interface BaselineOptions {
  equippedBowKey: string | undefined
  selectedArrowKey: string | null
  bows: readonly GearRow[]
  arrows: readonly GearRow[]
  ownershipMap: GearOwnershipMap | null
  arrowProvenances: ReadonlyMap<string, TierProvenance>
}

function computeEquippedBaseline(opts: BaselineOptions & { bowProvenanceSource?: TierProvenance['kind'] }): TaggedValue | undefined {
  const { equippedBowKey, selectedArrowKey, bows, arrows, ownershipMap, arrowProvenances, bowProvenanceSource } = opts
  if (!equippedBowKey || !selectedArrowKey) return undefined
  const equippedBow = bows.find(b => b.key === equippedBowKey)
  const arrow = arrows.find(a => a.key === selectedArrowKey)
  if (!equippedBow || !arrow) return undefined
  const eqProv = resolveBowProvenance({ 
    row: equippedBow, 
    ownershipMap, 
    equippedBowKey, 
    simulatedTier: undefined, 
    preferEquipped: true,
    userSelectedSource: bowProvenanceSource,
  })
  const arrowProv = arrowProvenances.get(selectedArrowKey)
  if (!arrowProv) return undefined
  return computeArcheryPair({
    bow: { row: { key: equippedBow.key, name: equippedBow.name, dmg: equippedBow.stats.DMG, atkDelay: equippedBow.stats.DELAY, range: equippedBow.stats.RANGE?.toString(), slot: 'RANGE' }, provenance: eqProv },
    arrow: { row: { key: arrow.key, name: arrow.name, dmg: arrow.stats.DMG, atkDelay: undefined, range: arrow.stats.RANGE?.toString(), slot: 'AMMO' }, provenance: arrowProv },
  }).combinedRatio
}

export function useArcheryCompareState({ rows, allRows, ownershipMap, equippedBySlot }: UseArcheryCompareStateOptions) {
  const dropdownCorpus = allRows ?? rows
  const bows = useMemo(() => selectBows(rows), [rows])
  const arrows = useMemo(() => selectArrows(rows), [rows])
  const dropdownBows = useMemo(() => selectBows(dropdownCorpus), [dropdownCorpus])
  const dropdownArrows = useMemo(() => selectArrows(dropdownCorpus), [dropdownCorpus])

  const [prefs, setPrefs] = useRemembered<ArcheryComparePrefsType>('eq.gear.archeryCompare', (raw) => {
    try {
      const parsed = (typeof raw === 'object' && raw !== null)
        ? raw as Partial<ArcheryComparePrefsType>
        : (typeof raw === 'string' ? JSON.parse(raw) : {}) as Partial<ArcheryComparePrefsType>
      return { ...DEFAULT_ARCHERY_COMPARE_PREFS, ...parsed }
    } catch {
      return DEFAULT_ARCHERY_COMPARE_PREFS
    }
  })

  const [selectedBowKey, setSelectedBowKey] = useState<string | null>(null)
  const [selectedArrowKey, setSelectedArrowKey] = useState<string | null>(null)
  const [bowSimulatedTier, setBowSimulatedTier] = useState(0)
  const [arrowSimulatedTier, setArrowSimulatedTier] = useState(0)
  const [manualArrowDamage, setManualArrowDamage] = useState<string>('')
  const [showManualArrow, setShowManualArrow] = useState(false)
  const isManualArrowMode = showManualArrow && manualArrowDamage !== ''
  const equippedBowKey = useMemo(() => (equippedBySlot.get('RANGE') ?? equippedBySlot.get('PRIMARY'))?.key, [equippedBySlot])

  const handleSort = useCallback((key: typeof prefs.sortKey) => {
    setPrefs({ ...prefs, sortKey: key, sortDir: prefs.sortKey === key && prefs.sortDir === 'desc' ? 'asc' : 'desc' })
  }, [prefs, setPrefs])

  const handleModeChange = useCallback((mode: typeof prefs.mode) => {
    setPrefs({ ...prefs, mode })
  }, [prefs, setPrefs])

  const handleBowProvenanceChange = useCallback((prov: TierProvenance) => {
    setPrefs({ ...prefs, bowProvenance: prov })
    if (prov.kind === 'simulated' && 'tier' in prov) setBowSimulatedTier(prov.tier)
  }, [prefs, setPrefs])

  const handleArrowProvenanceChange = useCallback((prov: TierProvenance) => {
    setPrefs({ ...prefs, arrowProvenance: prov })
    if (prov.kind === 'simulated' && 'tier' in prov) setArrowSimulatedTier(prov.tier)
    setShowManualArrow(prov.kind === 'manual')
  }, [prefs, setPrefs])

  const handleBowSelect = useCallback((key: string | null) => setSelectedBowKey(key), [])
  const handleArrowSelect = useCallback((key: string | null) => setSelectedArrowKey(key), [])

  const bowProvenances = useMemo(() => {
    const map = new Map<string, TierProvenance>()
    for (const bow of bows) {
      const prov = resolveBowProvenance({
        row: bow, ownershipMap, equippedBowKey, simulatedTier: bowSimulatedTier,
        preferEquipped: prefs.bowProvenance.kind === 'equipped' || prefs.bowProvenance.kind === 'owned',
        userSelectedSource: prefs.bowProvenance.kind,
      })
      map.set(bow.key, prov)
    }
    return map
  }, [bows, ownershipMap, equippedBowKey, bowSimulatedTier, prefs.bowProvenance])

  const arrowProvenances = useMemo(() => {
    const map = new Map<string, TierProvenance>()
    const manualDamage = showManualArrow ? parseManualArrowDamage(manualArrowDamage) : undefined
    for (const arrow of dropdownArrows) {
      const prov = resolveArrowProvenance({
        row: arrow, ownershipMap, simulatedTier: arrowSimulatedTier,
        manualDamage: prefs.arrowProvenance.kind === 'manual' ? manualDamage : undefined,
        userSelectedSource: prefs.arrowProvenance.kind,
      })
      map.set(arrow.key, prov)
    }
    return map
  }, [dropdownArrows, ownershipMap, arrowSimulatedTier, prefs.arrowProvenance.kind, showManualArrow, manualArrowDamage])

  const equippedBaselineRatio = useMemo(
    () => computeEquippedBaseline({
      equippedBowKey, selectedArrowKey, bows: dropdownBows, arrows: dropdownArrows, ownershipMap, arrowProvenances,
      bowProvenanceSource: prefs.bowProvenance.kind,
    }),
    [equippedBowKey, selectedArrowKey, dropdownBows, dropdownArrows, ownershipMap, arrowProvenances, prefs.bowProvenance.kind]
  )

  const bowCompareRows = useMemo(() => buildBowCompareRows({
    bows: dropdownBows, arrows: dropdownArrows, selectedArrowKey, isManualArrowMode, manualArrowDamage,
    bowProvenances, arrowProvenances, equippedBaselineRatio,
  }), [dropdownBows, dropdownArrows, selectedArrowKey, isManualArrowMode, manualArrowDamage, bowProvenances, arrowProvenances, equippedBaselineRatio])

  const arrowCompareRows = useMemo(() => buildArrowCompareRows({
    bows: dropdownBows, arrows: dropdownArrows, selectedBowKey, bowProvenances, arrowProvenances,
  }), [dropdownBows, dropdownArrows, selectedBowKey, bowProvenances, arrowProvenances])

  const sortedBowRows = useMemo(() => sortBowRows(bowCompareRows, prefs.sortKey, prefs.sortDir), [bowCompareRows, prefs.sortKey, prefs.sortDir])
  const sortedArrowRows = useMemo(() => sortArrowRows(arrowCompareRows, prefs.sortKey, prefs.sortDir), [arrowCompareRows, prefs.sortKey, prefs.sortDir])

  return {
    prefs, setPrefs,
    selectedBowKey, setSelectedBowKey,
    selectedArrowKey, setSelectedArrowKey,
    bowSimulatedTier, setBowSimulatedTier,
    arrowSimulatedTier, setArrowSimulatedTier,
    manualArrowDamage, setManualArrowDamage,
    showManualArrow, setShowManualArrow,
    isManualArrowMode,
    dropdownBows, dropdownArrows,
    bowProvenances, arrowProvenances,
    equippedBaselineRatio,
    sortedBowRows, sortedArrowRows,
    handleSort, handleModeChange,
    handleBowProvenanceChange, handleArrowProvenanceChange,
    handleBowSelect, handleArrowSelect,
  }
}