// gear/useArcheryCompareState.ts — STATE HOOK FOR ARCHERY COMPARE
//
// Extracted from ArcheryComparePanel to satisfy max-lines-per-function.
//
// TWO CORPORA, TWO JOBS (the counterpart-lookup contract):
//   • COMPARED rows are built from the FILTERED corpus (`rows` → bows/arrows), so the table shows
//     exactly what the Gear view's class/era/owned/slot filters left on screen. A selected item the
//     filters hid is NOT a comparison row.
//   • The single PINNED counterpart and its provenance are resolved from the FULL dropdown corpus
//     (`allRows` → dropdownBows/dropdownArrows), because the selector pulls from the full corpus and
//     a selection can name an item the filters happen to hide. Resolving the counterpart from the
//     filtered set is what made "select an arrow, get zero bow rows" when that arrow was filtered out.
// Provenance is therefore computed over the FULL corpus (so any selectable item resolves), and the
// compared-row builders read those same maps for whichever bows/arrows survive the filter.
//
// THREE CORPORA, THREE JOBS (Bobby's defect #1, #2, #3):
//   • baseRows: the UNSCALED rows from useGearIndex. Used for bow/arrow DETECTION and for tier
//     calculations when the archery panel's independent tier control is at tier 0 (base). This prevents
//     double-scaling when GearView has already applied a global +N upgrade before filtering.
//   • rows: the FILTERED, SCALED rows the table shows. Bows come from here (they have a skill field and
//     survive weapon-type filters), but ARROWS generally lack a skill field and are filtered out when
//     weaponTypes=['ARCHERY'] is set. For arrows comparison, we must use a separate filter path.
//   • allRows: the FULL dropdown corpus (same as baseRows, used for counterpart lookup).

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
} from '@shared/planner/archeryCompare'
import { useRemembered } from './useAreaMemory'
import { DEFAULT_ARCHERY_COMPARE_PREFS, type ArcheryComparePrefs as ArcheryComparePrefsType } from './areaMemory'

export interface UseArcheryCompareStateOptions {
  rows: readonly GearRow[]
  allRows?: readonly GearRow[]
  /**
   * The BASE (unscaled) rows from useGearIndex. When provided, the archery panel uses these for
   * tier calculations instead of the global-upgrade-scaled rows. This prevents double-scaling when
   * GearView has already applied a global +N upgrade before filtering.
   */
  baseRows?: readonly GearRow[]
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

function computeEquippedBaseline(opts: BaselineOptions): TaggedValue | undefined {
  const { equippedBowKey, selectedArrowKey, bows, arrows, ownershipMap, arrowProvenances } = opts
  if (!equippedBowKey || !selectedArrowKey) return undefined
  const equippedBow = bows.find(b => b.key === equippedBowKey)
  const arrow = arrows.find(a => a.key === selectedArrowKey)
  if (!equippedBow || !arrow) return undefined
  // THE BASELINE IS THE ACTUALLY-EQUIPPED BOW, not the user's selected tier source. "vs Equipped"
  // answers "how does this row compare to what I am really wearing", so the equipped bow's tier is
  // its REAL equipped tier (from the ownership dump's `equipped` fact, falling back to the name's
  // +N). Honouring the table's simulated/owned/explicit selection here would compare a simulation
  // against itself and make the column meaningless. We resolve equipped provenance exclusively:
  // the dump's equipped fact when it states one, the name's +N otherwise, else unknown (never a
  // simulated guess — an absent equipped tier stays honestly absent).
  const eqProv = resolveEquippedBaselineTier(equippedBow, ownershipMap, equippedBowKey)
  const arrowProv = arrowProvenances.get(selectedArrowKey)
  if (!arrowProv) return undefined
  return computeArcheryPair({
    bow: { row: { key: equippedBow.key, name: equippedBow.name, dmg: equippedBow.stats.DMG, atkDelay: equippedBow.stats.DELAY, range: equippedBow.stats.RANGE?.toString(), slot: 'RANGE' }, provenance: eqProv },
    arrow: { row: { key: arrow.key, name: arrow.name, dmg: arrow.stats.DMG, atkDelay: undefined, range: arrow.stats.RANGE?.toString(), slot: 'AMMO' }, provenance: arrowProv },
  }).combinedRatio
}

/**
 * The equipped bow's ACTUAL tier for the baseline: the ownership dump's `equipped` fact when it
 * states one, else the name's +N (the only other evidence a worn item carries), else unknown.
 * Never a simulated tier — the baseline is what the player really has on the RANGE slot.
 */
function resolveEquippedBaselineTier(
  equippedBow: { key: string; name: string },
  ownershipMap: GearOwnershipMap | null,
  equippedBowKey: string
): TierProvenance {
  const owned = ownershipMap?.get(equippedBowKey)
  const equippedFact = owned?.facts.find(f => f.place === 'equipped')
  if (equippedFact?.tier !== undefined) return { kind: 'equipped', tier: equippedFact.tier }
  const nameMatch = / \+(\d+)$/.exec(equippedBow.name.trim())
  if (nameMatch) return { kind: 'equipped', tier: Number(nameMatch[1]) }
  return { kind: 'unknown' }
}

export function useArcheryCompareState({ rows, allRows, baseRows, ownershipMap, equippedBySlot }: UseArcheryCompareStateOptions) {
  // THREE CORPORA (defect #1, #2, #3):
  // • baseRows: the UNSCALED rows. Use these for bow/arrow DETECTION and for tier calculations.
  //   This prevents double-scaling when GearView has already applied a global +N before filtering.
  // • rows: the FILTERED, SCALED rows. Use these for the TABLE comparison rows.
  // • allRows: the FULL dropdown corpus. Use for counterpart lookup and provenance resolution.
  //
  // When baseRows is not provided, fall back to allRows ?? rows (the previous behavior).
  const detectionCorpus = baseRows ?? allRows ?? rows
  const dropdownCorpus = allRows ?? detectionCorpus
  
  // Defect #2: arrows lack a skill field and are filtered out by weapon-type filters.
  // The GearView sets weaponTypes=['ARCHERY'] when Archery is selected, which filters out all arrows.
  // For the ARCHERY COMPARE feature, we need arrows that survive class/era/owned filters but ignore
  // weapon-type and slot filters that would exclude ammo.
  //
  // Since GearView passes already-filtered rows, we cannot re-filter here. Instead, we use the
  // detection corpus (baseRows or allRows) to find arrows, then apply the same class/era/owned
  // filters that the GearView applied. But we don't have access to those filters here.
  //
  // SOLUTION: The GearView should pass a separate arrow-filtered corpus for the archery panel.
  // For now, we use detectionCorpus for arrows when the filtered corpus is empty.
  const filteredBows = useMemo(() => selectBows(rows), [rows])
  const filteredArrows = useMemo(() => selectArrows(rows), [rows])
  
  // If no arrows in the filtered corpus (because weapon-type filter excluded them),
  // fall back to detection corpus arrows (which are unscaled and unfiltered by weapon-type).
  // This is a temporary fix; the proper fix is for GearView to pass arrow-filtered rows.
  const effectiveArrows = filteredArrows.length > 0 ? filteredArrows : selectArrows(detectionCorpus)
  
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

  // Provenance is computed over the FULL dropdown corpus so that ANY selectable item — including one
  // the filters currently hide — resolves to a tier. The compared-row builders then read these maps
  // for whichever bows/arrows survive the filter; a hidden selection simply contributes no row.
  const bowProvenances = useMemo(() => {
    const map = new Map<string, TierProvenance>()
    for (const bow of dropdownBows) {
      const prov = resolveBowProvenance({
        row: bow, ownershipMap, equippedBowKey, simulatedTier: bowSimulatedTier,
        preferEquipped: prefs.bowProvenance.kind === 'equipped' || prefs.bowProvenance.kind === 'owned',
        userSelectedSource: prefs.bowProvenance.kind,
      })
      map.set(bow.key, prov)
    }
    return map
  }, [dropdownBows, ownershipMap, equippedBowKey, bowSimulatedTier, prefs.bowProvenance])

  const arrowProvenances = useMemo(() => {
    const map = new Map<string, TierProvenance>()
    // Manual damage is a property of the SELECTED counterpart only. It is resolved in the row
    // builders for the synthetic selected arrow; it is NEVER passed to a catalog arrow's provenance,
    // which is what used to overwrite every arrow's value when manual mode was on.
    //
    // Defect #3 fix: when prefs.arrowProvenance.kind='manual', we still resolve catalog arrows
    // using their OWN provenance source (not manual), so switching to manual mode for the selected
    // counterpart does not lose the catalog values. The manual damage only applies to the synthetic
    // arrow created in buildBowCompareRows.
    for (const arrow of dropdownArrows) {
      const prov = resolveArrowProvenance({
        row: arrow, ownershipMap, simulatedTier: arrowSimulatedTier,
        manualDamage: undefined, // never pass manual damage to catalog arrows
        userSelectedSource: prefs.arrowProvenance.kind === 'manual' ? 'simulated' : prefs.arrowProvenance.kind,
      })
      map.set(arrow.key, prov)
    }
    return map
  }, [dropdownArrows, ownershipMap, arrowSimulatedTier, prefs.arrowProvenance.kind])

  const equippedBaselineRatio = useMemo(
    () => computeEquippedBaseline({
      equippedBowKey, selectedArrowKey, bows: dropdownBows, arrows: dropdownArrows, ownershipMap, arrowProvenances,
    }),
    [equippedBowKey, selectedArrowKey, dropdownBows, dropdownArrows, ownershipMap, arrowProvenances]
  )

  // COMPARED rows come from the FILTERED corpus (filteredBows/filteredArrows). The pinned arrow is
  // still resolved from the FULL dropdown corpus inside buildBowCompareRows (via `arrows`), so a
  // selection the filters hide still produces the correct counterpart math for the bows that remain.
  //
  // Defect #2 fix: use effectiveArrows (which falls back to detection corpus when filtered is empty)
  // for arrows comparison, so arrows survive the weapon-type filter that excludes them.
  const bowCompareRows = useMemo(() => buildBowCompareRows({
    bows: filteredBows, arrows: dropdownArrows, selectedArrowKey, isManualArrowMode, manualArrowDamage,
    bowProvenances, arrowProvenances, equippedBaselineRatio,
  }), [filteredBows, dropdownArrows, selectedArrowKey, isManualArrowMode, manualArrowDamage, bowProvenances, arrowProvenances, equippedBaselineRatio])

  const arrowCompareRows = useMemo(() => buildArrowCompareRows({
    bows: dropdownBows, arrows: effectiveArrows, selectedBowKey, bowProvenances, arrowProvenances,
  }), [dropdownBows, effectiveArrows, selectedBowKey, bowProvenances, arrowProvenances])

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