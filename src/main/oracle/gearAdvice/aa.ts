// ============================================================================
// gearAdvice AA — the advancement read, computed by the REAL planner arithmetic
// in src/shared/aaPlanner.ts: `catalogIndex` keys the committed catalog,
// `heldRanks` joins the engine's AA ledger and the user's stated ranks against
// it, `evaluatePlan` prices a plan and states the shortfall and the ETA, and
// `rowBlocked` says which steps cannot be bought yet. The ledger and the plan
// are engine/renderer owned, so the default dep answers a gap and this step
// discloses it; the catalog itself is committed and always readable.
// ============================================================================

import { catalogIndex, evaluatePlan, heldRanks, rowBlocked } from '../../../shared/aaPlanner'
import { recordOutcome } from './equipped'
import { formatEta, joinCapped, makeRecord } from './records'
import type { GearRun } from './types'

const AA_ATTRIBUTION =
  'EQ Oracle AA planner: src/shared/aaPlanner.ts heldRanks()/evaluatePlan()/rowBlocked() over the committed AA catalog'

export async function aaStep(run: GearRun): Promise<void> {
  const [state, catalog] = await Promise.all([run.facts.aaState(), run.facts.aaCatalog()])
  recordOutcome(run, state)
  recordOutcome(run, catalog)
  if (state.status !== 'ok') return
  if (catalog.status !== 'ok') return
  const index = catalogIndex(catalog.value.entries)
  const { held, unmatched } = heldRanks(state.value.ledger, state.value.stated, index)
  const { rows, totals } = evaluatePlan(state.value.planSteps, index, held, state.value.ctx)
  const lines = [
    `Plan: ${String(rows.length)} steps; ${String(totals.needed)} points needed, ${String(totals.banked)} banked`,
    `Shortfall: ${String(totals.shortfall)} points (${formatEta(totals.etaMs)})`,
    `Held ranks known for ${String(held.size)} abilities`
  ]
  if (totals.unknownRanks > 0) {
    lines.push(`${String(totals.unknownRanks)} rank(s) the wiki does not price are counted, not summed`)
  }
  if (unmatched.length > 0) {
    lines.push(`Ledger names the catalog does not know: ${unmatched.slice(0, 6).join(', ')}`)
  }
  lines.push(...rowLines(rows))
  run.used(AA_ATTRIBUTION)
  run.add(makeRecord({
    kind: 'character',
    title: 'Alternative advancement plan',
    text: joinCapped(lines, 18),
    attribution: AA_ATTRIBUTION,
    date: null,
    url: null
  }))
}

function rowLines(rows: ReturnType<typeof evaluatePlan>['rows']): string[] {
  const lines: string[] = []
  for (const row of rows.slice(0, 8)) {
    const blocked = rowBlocked(row)
    lines.push(`${row.name}: rank ${String(row.from)} to ${String(row.to)}, ${String(row.cost)} points${blocked ? ' (blocked)' : ''}`)
  }
  if (rows.length > 8) lines.push(`...and ${String(rows.length - 8)} more steps`)
  return lines
}