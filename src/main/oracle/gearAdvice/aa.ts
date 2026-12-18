// ============================================================================
// Engine purchases are historical. Only complete planner inputs support a plan verdict.
// ============================================================================

import { computeAAAccounting } from '../../../shared/aa'
import { aaLedger } from '../../../shared/aaLedger'
import { catalogIndex, evaluatePlan, heldRanks, rowBlocked } from '../../../shared/aaPlanner'
import { recordOutcome } from './equipped'
import { formatEta, joinCapped, makeRecord } from './records'
import type { GearRun, LoggedAa } from './types'

const AA_ATTRIBUTION =
  'EQ Oracle AA planner: src/shared/aaPlanner.ts heldRanks()/evaluatePlan()/rowBlocked() over the committed AA catalog'

export async function aaStep(run: GearRun): Promise<void> {
  const state = await run.facts.aaState()
  recordOutcome(run, state)
  if (state.status !== 'ok') return
  if ('aaSpends' in state.value) {
    loggedAaRecord(run, state.value)
    return
  }
  const catalog = await run.facts.aaCatalog()
  recordOutcome(run, catalog)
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

function loggedAaRecord(run: GearRun, { aaGains, aaSpends }: LoggedAa): void {
  run.gap('renderer AA plan', 'stated ranks, respec history and plan steps are stored in renderer localStorage; current ranks and plan costs are unknown')
  const balance = aaGains.length
    ? `${computeAAAccounting(aaGains, aaSpends).unspent} unspent AA points after logged purchases`
    : 'AA balance unknown: no logged balance'
  const ledger = aaLedger(aaSpends)
  const lines = [balance, `Logged purchases for ${ledger.length} abilities, not confirmed current ranks.`]
  lines.push(...ledger.map(row => `${row.name}: highest logged rank ${row.topRank}`))
  run.add(makeRecord({
    kind: 'character',
    title: 'Logged AA purchases and balance',
    text: joinCapped(lines, 18),
    attribution: 'Engine leveling snapshot via shared/aaLedger.ts and shared/aa.ts computeAAAccounting()'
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