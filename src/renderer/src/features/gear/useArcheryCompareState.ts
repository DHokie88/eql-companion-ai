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
import type { ItemTypeIndex } from '@shared/planner/archeryCompare'
import {
  type TierProvenance,
  type TaggedValue,
  resolveBowProvenance,
  resolveArrowProvenance,
  computeArcheryPair,
  selectBows,
  selectArrows,
  selectTopArrows,
  eligibleTopArrows,
  withPinnedBow,
  selectComparisonBows,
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
  arrowRows?: readonly GearRow[]
  ownershipMap: GearOwnershipMap | null
  equippedBySlot: ReadonlyMap<string, { key: string; tier?: number }>
  itemTypeIndex?: ItemTypeIndex | null
}

interface BaselineOptions {
  equippedBowKey: string | undefined
  equippedBowTier: number | undefined
  selectedArrowKey: string | null
  bows: readonly GearRow[]
  arrows: readonly GearRow[]
  ownershipMap: GearOwnershipMap | null
  arrowProvenances: ReadonlyMap<string, TierProvenance>
  /** Manual arrow damage when user has selected manual entry mode. */
  manualArrowDamage?: number
}

function computeEquippedBaseline(opts: BaselineOptions): TaggedValue | undefined {
  const { equippedBowKey, selectedArrowKey, bows, arrows, ownershipMap, arrowProvenances, manualArrowDamage } = opts
  if (!equippedBowKey) return undefined
  const equippedBow = bows.find(b => b.key === equippedBowKey)
  if (!equippedBow) return undefined

  // THE BASELINE IS THE ACTUALLY-EQUIPPED BOW, not the user's selected tier source. "vs Equipped"
  // answers "how does this row compare to what I am really wearing", so the equipped bow's tier is
  // its REAL equipped tier (from the ownership dump's `equipped` fact, falling back to the name's
  // +N). Honouring the table's simulated/owned/explicit selection here would compare a simulation
  // against itself and make the column meaningless. We resolve equipped provenance exclusively:
  // the dump's equipped fact when it states one, the name's +N otherwise, else unknown (never a
  // simulated guess — an absent equipped tier stays honestly absent).
  const eqProv = opts.equippedBowTier !== undefined
    ? { kind: 'equipped' as const, tier: opts.equippedBowTier }
    : resolveEquippedBaselineTier(equippedBow, ownershipMap, equippedBowKey)

  // If manual arrow damage is provided, use it for the baseline (same as candidate)
  let arrowProv: TierProvenance
  let arrowRow: { key: string; name: string; dmg: number | undefined; atkDelay: undefined; range: string | undefined; slot: 'AMMO' }

  if (manualArrowDamage !== undefined) {
    arrowProv = { kind: 'manual', damage: manualArrowDamage }
    arrowRow = { key: 'manual-arrow', name: 'Manual Arrow', dmg: manualArrowDamage, atkDelay: undefined, range: undefined, slot: 'AMMO' }
  } else if (selectedArrowKey) {
    const arrow = arrows.find(a => a.key === selectedArrowKey)
    if (!arrow) return undefined
    const prov = arrowProvenances.get(selectedArrowKey)
    if (!prov) return undefined
    arrowProv = prov
    arrowRow = { key: arrow.key, name: arrow.name, dmg: arrow.stats.DMG, atkDelay: undefined, range: arrow.stats.RANGE?.toString(), slot: 'AMMO' }
  } else {
    return undefined
  }

  return computeArcheryPair({
    bow: { row: { key: equippedBow.key, name: equippedBow.name, dmg: equippedBow.stats.DMG, atkDelay: equippedBow.stats.DELAY, range: equippedBow.stats.RANGE?.toString(), slot: 'RANGE' }, provenance: eqProv },
    arrow: { row: arrowRow, provenance: arrowProv },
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

interface UseArcheryCandidatesOptions {
  rows: readonly GearRow[]
  allRows?: readonly GearRow[]
  baseRows?: readonly GearRow[]
  arrowRows?: readonly GearRow[]
  itemTypeIndex?: ItemTypeIndex | null
}

function useArcheryCandidates(opts: UseArcheryCandidatesOptions) {
  // Table rows have already been scaled by Gear's global tier. Use them only to decide
  // which keys passed the filters; read damage from the unscaled index for this panel.
  const detectionCorpus = opts.baseRows ?? opts.allRows ?? opts.rows
  const dropdownCorpus = opts.allRows ?? detectionCorpus
  const baseByKey = useMemo(() => new Map(detectionCorpus.map(row => [row.key, row])), [detectionCorpus])
  const filteredBows = useMemo(
    () => selectBows(opts.rows, { items: opts.itemTypeIndex ?? undefined }).map(row => baseByKey.get(row.key) ?? row),
    [opts.rows, baseByKey, opts.itemTypeIndex]
  )
  // Gear supplies an explicitly filtered, unscaled ammo corpus. An empty list stays empty.
  const effectiveArrows = useMemo(() => selectArrows(opts.arrowRows ?? opts.rows, { items: opts.itemTypeIndex ?? undefined }), [opts.arrowRows, opts.rows, opts.itemTypeIndex])

  const dropdownBows = useMemo(() => selectBows(dropdownCorpus, { items: opts.itemTypeIndex ?? undefined }), [dropdownCorpus, opts.itemTypeIndex])
  const dropdownArrows = useMemo(() => selectTopArrows(dropdownCorpus, { items: opts.itemTypeIndex ?? undefined }), [dropdownCorpus, opts.itemTypeIndex])

  return { filteredBows, effectiveArrows, dropdownBows, dropdownArrows }
}

type ProvenanceKind = 'explicit' | 'owned' | 'equipped' | 'simulated' | 'manual' | 'unknown'
interface ProvenanceInput {
  kind: ProvenanceKind
  tier?: number
  place?: string
  damage?: number
}

function computeBowProvenances(opts: {
  dropdownBows: readonly GearRow[]
  ownershipMap: GearOwnershipMap | null
  equippedBowKey: string | undefined
  equippedBowTier?: number
  bowSimulatedTier: number
  bowProvenance: ProvenanceInput
}): Map<string, TierProvenance> {
  const map = new Map<string, TierProvenance>()
  for (const bow of opts.dropdownBows) {
    const prov = opts.bowProvenance.kind === 'equipped' && opts.equippedBowKey === bow.key && opts.equippedBowTier !== undefined
      ? { kind: 'equipped' as const, tier: opts.equippedBowTier }
      : resolveBowProvenance({
      row: bow, ownershipMap: opts.ownershipMap, equippedBowKey: opts.equippedBowKey, simulatedTier: opts.bowSimulatedTier,
      preferEquipped: opts.bowProvenance.kind === 'equipped' || opts.bowProvenance.kind === 'owned',
      userSelectedSource: opts.bowProvenance.kind,
    })
    map.set(bow.key, prov)
  }
  return map
}

function computeArrowProvenances(opts: {
  dropdownArrows: readonly GearRow[]
  ownershipMap: GearOwnershipMap | null
  arrowSimulatedTier: number
  arrowProvenanceKind: ProvenanceKind
  equippedArrow?: { key: string; tier?: number }
}): Map<string, TierProvenance> {
  const map = new Map<string, TierProvenance>()
  // Manual damage is a property of the SELECTED counterpart only. It is resolved in the row
  // builders for the synthetic selected arrow; it is NEVER passed to a catalog arrow's provenance,
  // which is what used to overwrite every arrow's value when manual mode was on.
  //
  // Defect #3 fix: when prefs.arrowProvenance.kind='manual', we still resolve catalog arrows
  // using their OWN provenance source (not manual), so switching to manual mode for the selected
  // counterpart does not lose the catalog values. The manual damage only applies to the synthetic
  // arrow created in buildBowCompareRows.
  for (const arrow of opts.dropdownArrows) {
    const prov = opts.arrowProvenanceKind === 'equipped' && opts.equippedArrow?.key === arrow.key && opts.equippedArrow.tier !== undefined
      ? { kind: 'equipped' as const, tier: opts.equippedArrow.tier }
      : resolveArrowProvenance({
      row: arrow, ownershipMap: opts.ownershipMap, simulatedTier: opts.arrowSimulatedTier,
      manualDamage: undefined, // never pass manual damage to catalog arrows
      userSelectedSource: opts.arrowProvenanceKind === 'manual' ? 'simulated' : opts.arrowProvenanceKind,
    })
    map.set(arrow.key, prov)
  }
  return map
}

export function useArcheryCompareState({ rows, allRows, baseRows, arrowRows, ownershipMap, equippedBySlot, itemTypeIndex }: UseArcheryCompareStateOptions) {
  const { filteredBows, effectiveArrows, dropdownBows, dropdownArrows } = useArcheryCandidates({
    rows, allRows, baseRows, arrowRows, itemTypeIndex
  })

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
  const isManualArrowMode = showManualArrow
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
  const handleArrowSelect = useCallback((key: string | null) => { setShowManualArrow(false); setSelectedArrowKey(key) }, [])

  const bowProvenances = useMemo(
    () => computeBowProvenances({
      dropdownBows, ownershipMap, equippedBowKey, equippedBowTier: (equippedBySlot.get('RANGE') ?? equippedBySlot.get('PRIMARY'))?.tier, bowSimulatedTier, bowProvenance: prefs.bowProvenance
    }),
    [dropdownBows, ownershipMap, equippedBowKey, equippedBySlot, bowSimulatedTier, prefs.bowProvenance]
  )

  const arrowProvenances = useMemo(
    () => computeArrowProvenances({
      dropdownArrows, ownershipMap, arrowSimulatedTier, arrowProvenanceKind: prefs.arrowProvenance.kind, equippedArrow: equippedBySlot.get('AMMO')
    }),
    [dropdownArrows, ownershipMap, equippedBySlot, arrowSimulatedTier, prefs.arrowProvenance.kind]
  )

  const manualArrowDamageNum = useMemo(() => {
    if (!showManualArrow || manualArrowDamage === '') return undefined
    const num = Number(manualArrowDamage)
    return Number.isFinite(num) && num >= 0 ? num : undefined
  }, [showManualArrow, manualArrowDamage])

  const equippedBaselineRatio = useMemo(
    () => computeEquippedBaseline({
      equippedBowKey, equippedBowTier: (equippedBySlot.get('RANGE') ?? equippedBySlot.get('PRIMARY'))?.tier,
      selectedArrowKey: isManualArrowMode ? null : selectedArrowKey, bows: dropdownBows, arrows: dropdownArrows, ownershipMap, arrowProvenances,
      manualArrowDamage: manualArrowDamageNum,
    }),
    [equippedBowKey, equippedBySlot, selectedArrowKey, isManualArrowMode, dropdownBows, dropdownArrows, ownershipMap, arrowProvenances, manualArrowDamageNum]
  )

  // COMPARED rows come from the FILTERED corpus (filteredBows/filteredArrows). The pinned arrow is
  // still resolved from the FULL dropdown corpus inside buildBowCompareRows (via `arrows`), so a
  // selection the filters hide still produces the correct counterpart math for the bows that remain.
  //
  // Arrow rows are separately filtered by Gear, retaining class/era/owned restrictions.
  const comparedBows = useMemo(() => withPinnedBow(filteredBows, dropdownBows, selectedBowKey), [filteredBows, dropdownBows, selectedBowKey])
  const bowCompareRows = useMemo(() => buildBowCompareRows({
    bows: comparedBows, arrows: dropdownArrows, selectedArrowKey, isManualArrowMode, manualArrowDamage,
    bowProvenances, arrowProvenances, equippedBaselineRatio,
  }), [comparedBows, dropdownArrows, selectedArrowKey, isManualArrowMode, manualArrowDamage, bowProvenances, arrowProvenances, equippedBaselineRatio])

  const topFilteredArrows = useMemo(() => eligibleTopArrows(dropdownArrows, effectiveArrows), [dropdownArrows, effectiveArrows])
  const arrowCompareRows = useMemo(() => buildArrowCompareRows({
    bows: dropdownBows, arrows: topFilteredArrows, selectedBowKey, bowProvenances, arrowProvenances,
  }), [dropdownBows, topFilteredArrows, selectedBowKey, bowProvenances, arrowProvenances])

  const sortedBowRows = useMemo(() => sortBowRows(bowCompareRows, prefs.sortKey, prefs.sortDir), [bowCompareRows, prefs.sortKey, prefs.sortDir])
  const sortedArrowRows = useMemo(() => sortArrowRows(arrowCompareRows, prefs.sortKey, prefs.sortDir), [arrowCompareRows, prefs.sortKey, prefs.sortDir])
  const comparisonBowRows = useMemo(() => selectComparisonBows(sortedBowRows, selectedBowKey), [sortedBowRows, selectedBowKey])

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
    sortedBowRows, sortedArrowRows, comparisonBowRows,
    handleSort, handleModeChange,
    handleBowProvenanceChange, handleArrowProvenanceChange,
    handleBowSelect, handleArrowSelect,
  }
}