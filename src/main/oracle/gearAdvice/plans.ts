// ============================================================================
// gearAdvice plans — the THREE saved planner documents, read through the real
// store accessors and reported with the real planner vocabulary: `planSlotLabel`
// names a cell the way the planner names it, and `extractionTier` states the
// mote tier a donor socket costs. Nothing here re-derives a plan; it reads the
// documents the user saved and says what they hold.
// ============================================================================

import type { GearSet } from '../../../shared/planner/gearSet'
import type { ExaltPlan, PlanSlotId, SocketType } from '../../../shared/planner/types'
import type { WishList } from '../../../shared/planner/wishlist'
import { extractionTier } from '../../../shared/planner/rules'
import { planSlotLabel } from '../../../shared/planner/types'
import { recordOutcome } from './equipped'
import { joinCapped, makeRecord } from './records'
import type { GearRun } from './types'

const PLANS_ATTRIBUTION =
  'EQ Oracle saved planner documents (src/main/storePlans.ts) read with src/shared/planner/rules.ts and planner/types.ts'

export async function plansStep(run: GearRun): Promise<void> {
  const outcome = await run.facts.plans()
  recordOutcome(run, outcome)
  if (outcome.status !== 'ok') return
  const { gearSets, exaltPlans, wishlist } = outcome.value
  const lines: string[] = []
  lines.push(...gearSetLines(gearSets))
  lines.push(...exaltPlanLines(exaltPlans))
  lines.push(...wishLines(wishlist))
  if (lines.length === 0) {
    run.gap('saved planner documents', 'no gear sets, exaltation plans or wish-list entries are saved for this character, so there is nothing to report beyond their emptiness')
    return
  }
  run.add(makeRecord({
    kind: 'character',
    title: 'Saved plans and wish list',
    text: joinCapped(lines, 24),
    attribution: PLANS_ATTRIBUTION,
    date: latestDate(gearSets, exaltPlans),
    url: null
  }))
}

function gearSetLines(sets: readonly GearSet[]): string[] {
  if (sets.length === 0) return []
  const lines = [`Gear sets saved: ${String(sets.length)}`]
  for (const set of sets.slice(0, 6)) {
    lines.push(`${set.name}: ${String(Object.keys(set.slots).length)} cells assigned`)
  }
  if (sets.length > 6) lines.push(`...and ${String(sets.length - 6)} more sets`)
  return lines
}

function exaltPlanLines(plans: readonly ExaltPlan[]): string[] {
  if (plans.length === 0) return []
  const lines = [`Exaltation plans saved: ${String(plans.length)}`]
  for (const plan of plans.slice(0, 6)) {
    const classes = plan.classes.length === 0 ? 'no classes stated' : plan.classes.join(', ')
    lines.push(`${plan.name}: ${classes}; ${summarisePlan(plan)}`)
  }
  if (plans.length > 6) lines.push(`...and ${String(plans.length - 6)} more plans`)
  return lines
}

/** Cells with a host, sockets planned, and the mote tier the deepest socket costs. */
function summarisePlan(plan: ExaltPlan): string {
  const cells = Object.keys(plan.slots) as PlanSlotId[]
  let hosts = 0
  let sockets = 0
  let deepest = 0
  for (const cell of cells) {
    const slot = plan.slots[cell]
    if (slot === undefined) continue
    if (slot.hostKey !== undefined) hosts += 1
    for (const type of Object.keys(slot.sockets) as SocketType[]) {
      if (slot.sockets[type] === undefined) continue
      sockets += 1
      deepest = Math.max(deepest, extractionTier(type))
    }
  }
  const parts = [`${String(hosts)} cells with a host`, `${String(sockets)} sockets planned`]
  if (deepest > 0) parts.push(`deepest socket tier ${String(deepest)}`)
  if (cells.length > 0) parts.push(`first cell ${planSlotLabel(cells[0])}`)
  return parts.join(', ')
}

function wishLines(list: WishList): string[] {
  if (list.entries.length === 0) return []
  const lines = [`Wish list: ${String(list.entries.length)} entries, ${String(list.clearedDone.length)} cleared`]
  for (const entry of list.entries.slice(0, 8)) {
    const kind = entry.kind === 'donor' && entry.socket !== undefined
      ? `donor for ${entry.effect ?? 'an unstated effect'} (${entry.socket}, tier ${String(extractionTier(entry.socket))})`
      : 'gear'
    lines.push(`${entry.name}: ${kind}`)
  }
  if (list.entries.length > 8) lines.push(`...and ${String(list.entries.length - 8)} more entries`)
  return lines
}

/** The newest `updatedAt` any saved document states, as an ISO date; null when none does. */
function latestDate(gearSets: readonly GearSet[], plans: readonly ExaltPlan[]): string | null {
  let newest = 0
  for (const set of gearSets) newest = Math.max(newest, set.updatedAt)
  for (const plan of plans) newest = Math.max(newest, plan.updatedAt)
  if (newest <= 0) return null
  return new Date(newest).toISOString()
}