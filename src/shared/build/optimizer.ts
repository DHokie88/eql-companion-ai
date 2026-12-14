import { WEAPON_CATEGORY_MEMBERS, weaponTypeOf } from '../planner/weaponType'
import { focusCover, type FocusCover } from './effectScore'
// THE BUILD OPTIMIZER (EQ Zera, 2026-09-06): candidates per slot, the best reachable set, and the
// upgrades from here to there — pure functions over the gear index rows the Gear tab already has.
//
// One row is scored once per profile (`itemScore`); a set's score is the sum over its cells. The
// reference set uses a distinct-item assignment and a haste-aware improvement. It remains an
// estimate because it does not enumerate every possible haste-dependent rearrangement.
//
// LOOPS, NOT `.filter`/`.sort` OVER ROWS: ruling 4 (eslint.domainMunging.mjs). The candidate list
// is sorted as `Scored` records, which is what a score is.

import type { ClassAbbr } from '../classCombo'
import type { GearRow } from '../planner/gear'
import { equipSlotOf, type PlanSlotId } from '../planner/types'
import { itemScore, type BuildWeights } from './profiles'
import { maximumAssignment } from './assignment'
import { estimatedManaGain, type ManaEstimate } from './manaEstimate'

export interface BuildContext {
  score?: (row: GearRow) => number
  /** Haste's weighted contribution, including any strategy cap. */
  hasteScore?: (row: GearRow) => number
  mana?: ManaEstimate
  classes: readonly ClassAbbr[]
  weights: BuildWeights
  /** rows the current filters exclude (out of era, not owned, …) */
  excluded?: (row: GearRow) => boolean
  /** Optional additional compatibility rule for a particular cell. */
  allowsCell?: (row: GearRow, cell: PlanSlotId) => boolean
  /** how many upgrade options `upgradesFor` lists per cell (default 3) */
  perCell?: number
  /** Items actually worn before any hypothetical plan swaps. */
  wornKeys?: ReadonlySet<string>
  /** A named item whose stats are unknown cannot be treated as an empty cell. */
  unknownCells?: ReadonlySet<PlanSlotId>
}

const DEFAULT_PER_CELL = 3

export interface Scored {
  row: GearRow
  score: number
}

/** A row a member of this loadout can wear: a stated class list that names none of ours excludes it. */
export function wearable(row: GearRow, classes: readonly ClassAbbr[]): boolean {
  if (row.classes.length === 0 || classes.length === 0) return true
  return row.classes.some((c) => classes.includes(c))
}

/** Every row that fits `cell` under the context, best first, each focus scored above `cover`. */
export function candidatesForCell(rows: readonly GearRow[], cell: PlanSlotId, ctx: BuildContext, _cover?: FocusCover): Scored[] {
  const slot = equipSlotOf(cell)
  const out: Scored[] = []
  for (const row of rows) {
    if (slot === null ? row.slots.length === 0 : !row.slots.includes(slot)) continue
    if (!wearable(row, ctx.classes)) continue
    if (row.flags.includes('Temporary') || ctx.excluded?.(row)) continue
    if (ctx.allowsCell && !ctx.allowsCell(row, cell)) continue
    out.push({ row, score: ctx.score ? ctx.score(row) : itemScore(row.stats, ctx.weights) })
  }
  out.sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name))
  return out
}

export type BuildSet = ReadonlyMap<PlanSlotId, GearRow | null>

/** The set's score under the weights: the sum over its filled cells. */
export function hastePoints(row: GearRow, weights: BuildWeights, hasteScore?: (row: GearRow) => number): number {
  return Math.max(0, hasteScore ? hasteScore(row) : (row.stats.HASTE ?? 0) * (weights.HASTE ?? 0))
}

export function buildScore(set: BuildSet, weights: BuildWeights, score?: (row: GearRow) => number, hasteScore?: (row: GearRow) => number): number {
  let total = 0
  let bestHaste = 0
  for (const row of set.values()) if (row) {
    const haste = hastePoints(row, weights, hasteScore)
    total += (score ? score(row) : itemScore(row.stats, weights)) - haste
    bestHaste = Math.max(bestHaste, haste)
  }
  return total + bestHaste
}

function otherHasteScore(set: BuildSet, cell: PlanSlotId, ctx: BuildContext): number {
  let best = 0
  for (const [otherCell, row] of set) if (otherCell !== cell && row) best = Math.max(best, hastePoints(row, ctx.weights, ctx.hasteScore))
  return best
}

/** Change to the whole set when one cell is replaced. */
export function replacementGain(candidate: GearRow, current: GearRow | null, otherHaste: number, ctx: BuildContext): number {
  const score = ctx.score ?? ((row: GearRow) => itemScore(row.stats, ctx.weights))
  const newHaste = hastePoints(candidate, ctx.weights, ctx.hasteScore)
  const oldHaste = current ? hastePoints(current, ctx.weights, ctx.hasteScore) : 0
  return score(candidate) - newHaste - (current ? score(current) - oldHaste : 0)
    + Math.max(otherHaste, newHaste) - Math.max(otherHaste, oldHaste)
    + (ctx.mana ? estimatedManaGain(ctx.mana, current, candidate) : 0)
}

function improveAssignment(out: Map<PlanSlotId, GearRow | null>, cells: readonly PlanSlotId[], rows: readonly GearRow[], ctx: BuildContext): void {
  let bestGain = 0
  let replacement: { cell: PlanSlotId; row: GearRow } | undefined
  const taken = new Set<string>()
  for (const row of out.values()) if (row) taken.add(row.key)
  for (const cell of cells) {
    const current = out.get(cell) ?? null
    const otherHaste = otherHasteScore(out, cell, ctx)
    for (const candidate of candidatesForCell(rows, cell, ctx)) {
      if (taken.has(candidate.row.key)) continue
      const gain = replacementGain(candidate.row, current, otherHaste, ctx)
      if (gain > bestGain) { bestGain = gain; replacement = { cell, row: candidate.row } }
    }
  }
  if (replacement) out.set(replacement.cell, replacement.row)
}

/**
 * An estimated strong set with distinct items and at most one haste contribution.
 */
export function bestBuild(rows: readonly GearRow[], cells: readonly PlanSlotId[], ctx: BuildContext): Map<PlanSlotId, GearRow | null> {
  const withoutHaste = { ...ctx, score: (row: GearRow) =>
    (ctx.score ? ctx.score(row) : itemScore(row.stats, ctx.weights)) - hastePoints(row, ctx.weights, ctx.hasteScore) }
  const lists = cells.map((cell) => candidatesForCell(rows, cell, withoutHaste).slice(0, cells.length))
  const picks = maximumAssignment(lists)
  const out = new Map<PlanSlotId, GearRow | null>(cells.map((cell, i) => [cell, picks[i] ?? null]))
  // Improve the additive assignment by the strongest single haste-aware replacement.
  improveAssignment(out, cells, rows, ctx)
  resolveHands(out, rows, cells, ctx)
  return out
}

/** A two-handed weapon — by its stated skill (`2H Slashing` …), the weapon-type fold's own table. */
export function isTwoHander(row: GearRow): boolean {
  const type = weaponTypeOf(row.skill)
  return type !== null && WEAPON_CATEGORY_MEMBERS.TWO_HAND.includes(type)
}

// Mask a displaced off-hand in the preview only. Undoing the primary swap restores it.
export function previewSet(worn: BuildSet, swaps: BuildSet): Map<PlanSlotId, GearRow | null> {
  const out = new Map(worn)
  for (const [cell, row] of swaps) out.set(cell, row)
  const main = out.get('PRIMARY')
  if (main && isTwoHander(main) && out.has('SECONDARY')) out.set('SECONDARY', null)
  return out
}

function resolveHands(out: Map<PlanSlotId, GearRow | null>, rows: readonly GearRow[], cells: readonly PlanSlotId[], ctx: BuildContext): void {
  const main = out.get('PRIMARY')
  if (!main || !isTwoHander(main) || !cells.includes('SECONDARY')) return
  const taken = takenExcept(out, 'PRIMARY')
  const haste = otherHasteScore(out, 'PRIMARY', ctx)
  // Both options start from the same tentative assignment, before clearing SECONDARY.
  let best = -offhandCost(main, out, ctx)
  let pick: GearRow | null = null
  for (const { row } of candidatesForCell(rows, 'PRIMARY', ctx)) {
    if (isTwoHander(row) || taken.has(row.key)) continue
    const gain = replacementGain(row, main, haste, ctx)
    if (gain > best) { best = gain; pick = row }
  }
  if (pick) out.set('PRIMARY', pick)
  else out.set('SECONDARY', null)
}

// Compute the loss AFTER changing primary. Haste that the new item covers is not lost.
function offhandCost(row: GearRow, set: BuildSet, ctx: BuildContext): number {
  const off = set.get('SECONDARY')
  if (!off) return 0
  const next = new Map(set).set('PRIMARY', row)
  const covered = otherHasteScore(next, 'SECONDARY', ctx)
  const haste = hastePoints(off, ctx.weights, ctx.hasteScore)
  const current = set.get('PRIMARY') ?? null
  const mana = ctx.mana ? estimatedManaGain(ctx.mana, current, row) - estimatedManaGain(ctx.mana, current, row, off) : 0
  return equippedScore(off, ctx) - Math.min(haste, covered) + mana
}

export function handsCost(row: GearRow, cell: PlanSlotId, set: BuildSet, ctx: BuildContext): number | null {
  if (cell === 'PRIMARY' && isTwoHander(row)) return offhandCost(row, set, ctx)
  if (cell === 'SECONDARY') {
    const main = set.get('PRIMARY') ?? null
    if (main !== null && isTwoHander(main)) return null
  }
  return 0
}

export interface CellUpgrade {
  cell: PlanSlotId
  current: GearRow | null
  currentScore: number
  /** the candidates that beat what is worn, best first, each with its gain */
  options: (Scored & { delta: number; mana?: { raw: number; derived: number; weight: number } })[]
}

function displacedOffhand(set: BuildSet, cell: PlanSlotId, row: GearRow): GearRow | null {
  return cell === 'PRIMARY' && isTwoHander(row) ? set.get('SECONDARY') ?? null : null
}

function manaBreakdown(mana: ManaEstimate, current: GearRow | null, candidate: GearRow, off?: GearRow | null): NonNullable<CellUpgrade['options'][number]['mana']> {
  return { raw: (candidate.stats.MP ?? 0) - (current?.stats.MP ?? 0) - (off?.stats.MP ?? 0),
    derived: estimatedManaGain({ ...mana, manaWeight: 1 }, current, candidate, off), weight: mana.manaWeight }
}

export function unknownOffhand(row: GearRow, cell: PlanSlotId, unknown?: ReadonlySet<PlanSlotId>): boolean {
  return cell === 'PRIMARY' && isTwoHander(row) && unknown?.has('SECONDARY') === true
}

function equippedScore(row: GearRow | null, ctx: BuildContext): number {
  if (!row) return 0
  return ctx.score ? ctx.score(row) : itemScore(row.stats, ctx.weights)
}

function upgradesForCell({ rows, set, cell, ctx, worn, perCell }: { rows: readonly GearRow[]; set: BuildSet; cell: PlanSlotId; ctx: BuildContext; worn: ReadonlySet<string>; perCell: number }): CellUpgrade {
  const current = set.get(cell) ?? null
  const currentScore = equippedScore(current, ctx)
  const options: CellUpgrade['options'] = []
  if (ctx.unknownCells?.has(cell)) return { cell, current, currentScore, options }
  const otherHaste = otherHasteScore(set, cell, ctx)
  for (const c of candidatesForCell(rows, cell, ctx)) {
    if (worn.has(c.row.key)) continue
    if (unknownOffhand(c.row, cell, ctx.unknownCells)) continue
    const cost = handsCost(c.row, cell, set, ctx)
    if (cost === null) continue
    const delta = replacementGain(c.row, current, otherHaste, ctx) - cost
    if (delta > 0) {
      const mana = ctx.mana ? manaBreakdown(ctx.mana, current, c.row, displacedOffhand(set, cell, c.row)) : undefined
      options.push({ ...c, delta, ...(mana ? { mana } : {}) })
    }
  }
  options.sort((a, b) => b.delta - a.delta || a.row.name.localeCompare(b.row.name))
  return { cell, current, currentScore, options: options.slice(0, perCell) }
}

/**
 * For every cell, what would improve it — the candidates that score above what is worn there, both
 * scored against the focus the rest of the set holds, so a gain is what the swap would change.
 */
export function upgradesFor(rows: readonly GearRow[], set: BuildSet, cells: readonly PlanSlotId[], ctx: BuildContext): CellUpgrade[] {
  const perCell = ctx.perCell ?? DEFAULT_PER_CELL
  const worn = new Set<string>()
  for (const key of ctx.wornKeys ?? []) worn.add(key)
  for (const row of set.values()) if (row) worn.add(row.key)
  return cells.map((cell) => upgradesForCell({ rows, set, cell, ctx, worn, perCell }))
}

/** Keep the best options per slot and put the strongest slot improvements first. */
export function groupUpgrades(upgrades: readonly CellUpgrade[], perCell = 3): CellUpgrade[] {
  const groups: CellUpgrade[] = []
  for (const up of upgrades) {
    const options = up.options.slice(0, perCell)
    if (options.length > 0) groups.push({ ...up, options })
  }
  groups.sort((a, b) => b.options[0].delta - a.options[0].delta || a.cell.localeCompare(b.cell))
  return groups
}

/** Rank distinct items by their greatest single-slot gain across the entire set. */
export function rankUpgrades(upgrades: readonly CellUpgrade[], limit = 50): CellUpgrade[] {
  const best = new Map<string, CellUpgrade>()
  for (const up of upgrades) for (const option of up.options) {
    const previous = best.get(option.row.key)
    if (!previous || option.delta > previous.options[0].delta) best.set(option.row.key, { ...up, options: [option] })
  }
  return [...best.values()].sort((a, b) => b.options[0].delta - a.options[0].delta
    || a.options[0].row.name.localeCompare(b.options[0].row.name)).slice(0, limit)
}

export function coverExcept(set: BuildSet, skip: readonly PlanSlotId[]): Map<string, number> {
  const rows: (GearRow | null)[] = []
  for (const [cell, row] of set) if (!skip.includes(cell)) rows.push(row)
  return focusCover(rows)
}

function takenExcept(set: BuildSet, cell: PlanSlotId): Set<string> {
  const out = new Set<string>()
  for (const [c, row] of set) if (c !== cell && row) out.add(row.key)
  return out
}
